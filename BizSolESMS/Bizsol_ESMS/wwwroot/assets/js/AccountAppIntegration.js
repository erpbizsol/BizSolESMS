// NOTE: Menu.js (layout) me bhi global `authKeyData` (raw string) hai - naam clash na ho isliye alag naam.
const AAI_AUTH_RAW = sessionStorage.getItem('authKey');          // raw string -> 'Auth-Key' header
let AAI_AUTH = {};                                               // parsed object -> UserMaster_Code etc.
try { AAI_AUTH = JSON.parse(AAI_AUTH_RAW) || {}; } catch (e) { AAI_AUTH = {}; }

const appBaseURL = sessionStorage.getItem('AppBaseURL');
const AAI_API = appBaseURL + '/api/AccountAppIntegration';

const AAI_KEY_COLUMN = 'Code';
const AAI_HIDDEN_COLUMNS = ['Code', 'AppConfigID', 'AppConfigId', '__aaiIdx'];
const AAI_SQL_HIDDEN_COLUMNS = ['__aaiIdx'];

const AAI_GRID_ERP = {
    id: 'erp',
    tableId: 'aai-table-erp',
    headerId: 'aai-header-erp',
    bodyId: 'aai-body-erp',
    paginatorId: 'paginator-aai-table-erp',
    selectable: true,
    statusMode: 'transfer'
};
const AAI_GRID_SQL = {
    id: 'sql',
    tableId: 'aai-table-sql',
    headerId: 'aai-header-sql',
    bodyId: 'aai-body-sql',
    paginatorId: 'paginator-aai-table-sql',
    selectable: false,
    statusMode: 'sql'
};

let G_AaiRows = [];
let G_AaiSqlRows = [];
let G_AaiSelected = new Set();
let AAI_GRID_XHR = null;
let AAI_SQL_XHR = null;
let G_AaiSqlGridBound = false;

function aaiGridState(grid) {
    return grid.id === 'sql'
        ? { rows: G_AaiSqlRows, setRows: function (v) { G_AaiSqlRows = v; } }
        : { rows: G_AaiRows, setRows: function (v) { G_AaiRows = v; } };
}

function aaiNormalizeRows(response) {
    if (Array.isArray(response)) return response;
    if (!response || typeof response !== 'object') return [];
    if (Array.isArray(response.data)) return response.data;
    if (Array.isArray(response.Data)) return response.Data;
    if (Array.isArray(response.$values)) return response.$values;
    if (Array.isArray(response.Table)) return response.Table;
    return [];
}

/** Error row = sirf Status/Msg. View ki row me Status = 'N' ho to bhi grid dikhao. */
function aaiPayloadError(response) {
    response = aaiNormalizeRows(response);
    if (!Array.isArray(response) || response.length === 0) return 'Record not found...!';
    var row = response[0] || {};
    var ignore = { Status: 1, status: 1, Msg: 1, Message: 1, message: 1, Inserted: 1, Updated: 1, Skipped: 1 };
    var hasBusiness = Object.keys(row).some(function (k) { return !ignore[k]; });
    if (hasBusiness) return '';
    if (row.Status === 'N' || row.status === 'N') return row.Msg || row.Message || row.message || 'Record not found...!';
    return '';
}

/* ============================== helpers ============================== */
function aaiPad2(n) { return String(n).padStart(2, '0'); }
function aaiTodayDmy() {
    var d = new Date();
    return aaiPad2(d.getDate()) + '-' + aaiPad2(d.getMonth() + 1) + '-' + d.getFullYear();
}
function aaiMonthStartDmy() {
    var d = new Date();
    return '01-' + aaiPad2(d.getMonth() + 1) + '-' + d.getFullYear();
}
function aaiDmyToIso(dmy) {
    var p = String(dmy || '').trim().split('-');
    return p.length === 3 ? p[2] + '-' + p[1] + '-' + p[0] : '';
}
function aaiDmyToDate(dmy) {
    var p = String(dmy || '').trim().split('-');
    return p.length === 3 ? new Date(+p[2], +p[1] - 1, +p[0]) : null;
}
function aaiEsc(v) {
    return String(v == null ? '' : v)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function aaiAuthHeader(xhr) { xhr.setRequestHeader('Auth-Key', AAI_AUTH_RAW); }

function aaiFormatCell(v) {
    if (v == null) return '';
    var m = /^(\d{4})-(\d{2})-(\d{2})T00:00:00/.exec(String(v));
    return m ? m[3] + '-' + m[2] + '-' + m[1] : v;
}

function aaiIsIsoDateValue(v) {
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(String(v == null ? '' : v));
}

function aaiTemplateName() {
    return ($('#ddlAaiTemplate option:selected').text() || '').trim();
}

function aaiShowGridCard(show) {
    if (show) {
        $('#aaiGridCard').show();
        $('#aaiStats').css('display', 'grid');
        $('#aaiEmptyState').hide();
    } else {
        $('#aaiGridCard').hide();
        $('#aaiStats').hide();
        $('#aaiEmptyState').show();
    }
}

function aaiUpdateToolbarForTab() {
    var erpActive = $('#aaiTabErpPane').hasClass('active');
    $('[data-aai-erp-only]').toggleClass('d-none', !erpActive);
    aaiRefreshSummaries();
}

function aaiCountByStatus(rows, grid) {
    var warn = 0, ok = 0;
    (rows || []).forEach(function (row) {
        var st = aaiStatusForRow(row, grid);
        if (grid.statusMode === 'sql') {
            if (st === 'FAILURE') warn++;
            else if (st === 'SUCCESS') ok++;
        } else if (st === 'PENDING') {
            warn++;
        } else {
            ok++;
        }
    });
    return { warn: warn, ok: ok, total: (rows || []).length };
}

function aaiRefreshSummaries() {
    var erpActive = $('#aaiTabErpPane').hasClass('active');
    var grid = erpActive ? AAI_GRID_ERP : AAI_GRID_SQL;
    var rows = erpActive ? G_AaiRows : G_AaiSqlRows;
    var c = aaiCountByStatus(rows, grid);
    $('#aaiErpTabCount').text(G_AaiRows.length);
    $('#aaiSqlTabCount').text(G_AaiSqlRows.length);
    $('#aaiWarnChip')
        .toggleClass('aai-chip-yellow', erpActive)
        .toggleClass('aai-chip-red', !erpActive)
        .text((erpActive ? 'Pending : ' : 'Failure : ') + c.warn);
    $('#aaiOkChip').text((erpActive ? 'Transferred : ' : 'Success : ') + c.ok);
    $('#aaiStatTotal').text(c.total);
    $('#aaiStatWarn').text(c.warn);
    $('#aaiStatOk').text(c.ok);
    $('#aaiStatWarnLabel').text(erpActive ? 'Pending' : 'Failure');
    $('#aaiStatOkLabel').text(erpActive ? 'Transferred' : 'Success');
    $('#aaiStatWarnCard').toggleClass('aai-stat-warn', erpActive).toggleClass('aai-stat-fail', !erpActive);
    $('#aaiGridSub').text(erpActive
        ? 'Yellow = Pending, Green = Transferred. Select rows, then Send to Application.'
        : 'Red = Failure, Green = Success. Hover a red row to see the reason.');
}

/* ============================== filters ============================== */
function aaiInitDatePickers() {
    $('#txtAaiFromDate, #txtAaiToDate').datepicker({
        format: 'dd-mm-yyyy', autoclose: true, todayHighlight: true
    });
    $('#txtAaiFromDate').datepicker('setDate', aaiMonthStartDmy());
    $('#txtAaiToDate').datepicker('setDate', aaiTodayDmy());
}

function aaiApplyTemplateState() {
    $('#txtAaiFromDate, #txtAaiToDate').prop('disabled', false);
}

function aaiValidateDates() {
    var from = aaiDmyToDate($('#txtAaiFromDate').val());
    var to = aaiDmyToDate($('#txtAaiToDate').val());
    if (!from) { toastr.error('Please select From Date.'); $('#txtAaiFromDate').focus(); return false; }
    if (!to) { toastr.error('Please select To Date.'); $('#txtAaiToDate').focus(); return false; }
    if (from > to) { toastr.error('From Date cannot be greater than To Date.'); return false; }
    return true;
}

/* ============================== API 1 : template dropdown ============================== */
function aaiLoadTemplates() {
    $.ajax({
        url: `${AAI_API}/GetTallybusyTempletConfigrution`,
        type: 'GET',
        dataType: 'json',
        beforeSend: aaiAuthHeader,
        success: function (response) {
            var opts = '<option value="">Select Template</option>';
            (Array.isArray(response) ? response : []).forEach(function (item) {
                var code = item.Code != null ? item.Code : item.code;
                var desp = item.Desp != null ? item.Desp : item.desp;
                if (desp == null || desp === '') return;
                opts += '<option value="' + aaiEsc(code) + '">' + aaiEsc(desp) + '</option>';
            });
            $('#ddlAaiTemplate').html(opts);
        },
        error: function () {
            toastr.error('Error in api/AccountAppIntegration/GetTallybusyTempletConfigrution');
        }
    });
}

/* ============================== API : grid data ============================== */
function aaiLoadGrid(showMsg) {
    var template = $('#ddlAaiTemplate').val();
    if (!template) {
        aaiClearAllGrids();
        if (showMsg) toastr.error('Please select Template.');
        return;
    }
    if (!aaiValidateDates()) return;

    var fromDate = aaiDmyToIso($('#txtAaiFromDate').val());
    var toDate = aaiDmyToIso($('#txtAaiToDate').val());
    var templateName = aaiTemplateName();

    G_AaiSqlRows = [];
    G_AaiSqlGridBound = false;
    aaiClearGrid(AAI_GRID_ERP);
    aaiClearGrid(AAI_GRID_SQL);
    aaiActivateErpTab();

    aaiLoadErpGrid(template, fromDate, toDate, templateName, showMsg, function () {
        aaiLoadSqlGridAfterErpReady(template, fromDate, toDate, templateName, showMsg);
    });
}

function aaiActivateErpTab() {
    var erpBtn = document.getElementById('aaiTabErpBtn');
    if (!erpBtn) return;
    if (typeof bootstrap !== 'undefined' && bootstrap.Tab) {
        bootstrap.Tab.getOrCreateInstance(erpBtn).show();
    } else if (typeof $(erpBtn).tab === 'function') {
        $(erpBtn).tab('show');
    }
}

/** Tab 1 dikhe → sirf SQL grid khali → tab 2 bind */
function aaiLoadSqlGridAfterErpReady(template, fromDate, toDate, templateName, showMsg) {
    aaiClearGrid(AAI_GRID_SQL);
    G_AaiSqlRows = [];
    G_AaiSqlGridBound = false;
    aaiLoadSqlGrid(template, fromDate, toDate, templateName, showMsg);
}

function aaiEnsurePerPageSize() {
    var fallback = [{ PerPage: 400, PerPageOption: '10,20,50,100,400' }];
    try {
        var raw = sessionStorage.getItem('PerPageSize');
        if (raw) {
            var fromStore = JSON.parse(raw);
            if (fromStore && fromStore.length && fromStore[0].PerPageOption) {
                PerPageSize = fromStore;
                window.PerPageSize = fromStore;
                return;
            }
        }
    } catch (e) { /* ignore */ }
    PerPageSize = fallback;
    window.PerPageSize = fallback;
}

/** Filter.js pagination fail ho to bhi rows dikhen */
function aaiFallbackRenderGrid(grid, mappedRows, meta) {
    if (!mappedRows.length) return;
    var cols = Object.keys(mappedRows[0]);
    window['hiddenColumns_' + grid.bodyId] = meta.hiddenColumns || [];
    window['columnAlignment_' + grid.bodyId] = meta.ColumnAlignment || {};
    window['filteredData_' + grid.tableId] = mappedRows;
    window['filteredDataTemp_' + grid.tableId] = mappedRows;
    if (typeof window.renderTableHeader === 'function') {
        window.renderTableHeader(
            meta.hiddenColumns,
            grid.headerId,
            grid.bodyId,
            cols,
            false,
            meta.StringFilterColumn,
            meta.NumericFilterColumn,
            meta.DateFilterColumn,
            meta.StringdoubleFilterColumn
        );
    }
    if (typeof window.renderTable === 'function') {
        window.renderTable(mappedRows, grid.bodyId);
    }
}

function aaiEnsureGridHasRows(grid, mappedRows, meta) {
    var $body = $('#' + grid.bodyId);
    if ($body.length && $body.children('tr').length === 0 && mappedRows.length) {
        aaiFallbackRenderGrid(grid, mappedRows, meta);
    }
}

function aaiAttachPaginator(grid, mappedRows) {
    if (!mappedRows || !mappedRows.length) return;
    if (typeof window.createPaginator !== 'function' || typeof window.createPaginatorDropdown !== 'function') return;
    aaiEnsurePerPageSize();
    window['filteredData_' + grid.tableId] = mappedRows;
    window['filteredDataTemp_' + grid.tableId] = mappedRows;
    window['currentPage_' + grid.tableId] = 1;
    window['Paginator_' + grid.tableId] = true;
    try {
        window.createPaginator(grid.tableId, grid.bodyId);
        window.createPaginatorDropdown(grid.tableId);
        var ipp = parseInt($('#pageSize-' + grid.tableId).val(), 10);
        if (isNaN(ipp) || ipp < 1) ipp = 400;
        window['itemsPerPage_' + grid.tableId] = ipp;
        if (typeof window.renderTableWithPagination === 'function') {
            window.renderTableWithPagination(grid.tableId, grid.bodyId);
        }
    } catch (e) { /* dropdown/session fallback already applied */ }
}

function aaiReadRowIdx($tr, grid) {
    var attr = parseInt($tr.attr('data-aai-idx'), 10);
    if (!isNaN(attr)) return attr;
    var $chk = $tr.find('.chkAaiRow').first();
    if ($chk.length) {
        attr = parseInt($chk.attr('data-aai-idx'), 10);
        if (!isNaN(attr)) return attr;
    }
    var mapped = window['filteredData_' + grid.tableId];
    if (mapped && mapped[0]) {
        var col = Object.keys(mapped[0]).indexOf('__aaiIdx');
        if (col >= 0) {
            attr = parseInt($tr.children('td').eq(col).text(), 10);
            if (!isNaN(attr)) return attr;
        }
    }
    return parseInt($tr.attr('data-index'), 10);
}

function aaiHiddenColumnList(grid) {
    return (grid && grid.id === 'sql' ? AAI_SQL_HIDDEN_COLUMNS : AAI_HIDDEN_COLUMNS).slice();
}

function aaiVisibleDataColumns(rawRow, grid) {
    var hidden = aaiHiddenColumnList(grid);
    return Object.keys(rawRow || {}).filter(function (k) {
        return hidden.indexOf(k) === -1;
    });
}

/** Filter.js ke bina simple table — columns / special chars par header fail nahi hota */
function aaiRenderPlainGrid(grid, rawRows) {
    if (!rawRows || !rawRows.length) {
        aaiClearGrid(grid);
        return;
    }
    var cols = aaiVisibleDataColumns(rawRows[0], grid);
    if (grid.selectable) cols = ['Select'].concat(cols);

    var head = '<tr>';
    cols.forEach(function (c) { head += '<th>' + aaiEsc(c) + '</th>'; });
    head += '</tr>';
    $('#' + grid.headerId).html(head);

    var body = '';
    rawRows.forEach(function (row, idx) {
        body += '<tr data-aai-idx="' + idx + '">';
        cols.forEach(function (c) {
            if (c === 'Select' && grid.selectable) {
                var code = row[AAI_KEY_COLUMN];
                var st = aaiStatusForRow(row, grid);
                body += '<td><input type="checkbox" class="chkAaiRow" data-aai-idx="' + idx
                    + '" data-aai-status="' + aaiEsc(st) + '" value="'
                    + aaiEsc(String(code == null ? '' : code)) + '" title="Select" /></td>';
                return;
            }
            var v = row[c];
            if (typeof v === 'number') {
                body += '<td style="text-align:right">' + v + '</td>';
            } else {
                body += '<td>' + aaiEsc(aaiFormatCell(v)) + '</td>';
            }
        });
        body += '</tr>';
    });
    $('#' + grid.bodyId).html(body);
}

function aaiFixPagination(tableId, bodyId, fallbackRows) {
    var ipp = parseInt($('#pageSize-' + tableId).val(), 10);
    if (isNaN(ipp) || ipp < 1) {
        window['itemsPerPage_' + tableId] = 400;
        window['currentPage_' + tableId] = 1;
        var $ps = $('#pageSize-' + tableId);
        if ($ps.length) $ps.val(400);
    }
    var data = window['filteredData_' + tableId];
    if ((!data || !data.length) && fallbackRows && fallbackRows.length) {
        window['filteredData_' + tableId] = fallbackRows;
        window['filteredDataTemp_' + tableId] = fallbackRows;
        data = fallbackRows;
    }
    if (typeof window.renderTableWithPagination === 'function' && data && data.length) {
        window.renderTableWithPagination(tableId, bodyId);
    } else if (typeof window.renderTable === 'function' && data && data.length) {
        window.renderTable(data, bodyId);
    }
}

function aaiLoadErpGrid(template, fromDate, toDate, templateName, showMsg, afterDone) {
    if (AAI_GRID_XHR) AAI_GRID_XHR.abort();
    blockUI();
    AAI_GRID_XHR = $.ajax({
        url: `${AAI_API}/GetTemplateData?Template=${encodeURIComponent(template)}&FromDate=${fromDate}&ToDate=${toDate}`,
        type: 'GET',
        dataType: 'json',
        beforeSend: aaiAuthHeader,
        success: function (response) {
            response = aaiNormalizeRows(response);
            var err = aaiPayloadError(response);
            if (!err) {
                G_AaiRows = response;
                G_AaiSelected.clear();
                $('#aaiTemplateTitle').text(templateName);
                aaiShowGridCard(true);
                $('#aaiDataTabContent').addClass('active');
                aaiBindBizsolFilterGrid(AAI_GRID_ERP);
                aaiUpdateToolbarForTab();
                unblockUI();
                if (typeof afterDone === 'function') afterDone();
            } else if (showMsg) {
                G_AaiRows = [];
                aaiClearGrid(AAI_GRID_ERP);
                toastr.error(err);
                if (typeof afterDone === 'function') afterDone();
            }
        },
        error: function (xhr, status) {
            if (status === 'abort') return;
            aaiClearGrid(AAI_GRID_ERP);
            if (showMsg) toastr.error(aaiAjaxErrorMsg(xhr, 'GetTemplateData'));
            if (typeof afterDone === 'function') afterDone();
        },
        complete: function (xhr, status) {
            if (AAI_GRID_XHR === xhr) AAI_GRID_XHR = null;
            if (status !== 'abort' && !G_AaiRows.length && !AAI_SQL_XHR) unblockUI();
        }
    });
}

function aaiLoadSqlGrid(template, fromDate, toDate, templateName, showMsg) {
    if (AAI_SQL_XHR) AAI_SQL_XHR.abort();
    blockUI();
    AAI_SQL_XHR = $.ajax({
        url: `${AAI_API}/GetSqlTemplateData?Template=${encodeURIComponent(template)}&TemplateName=${encodeURIComponent(templateName)}&FromDate=${fromDate}&ToDate=${toDate}`,
        type: 'GET',
        dataType: 'json',
        beforeSend: aaiAuthHeader,
        success: function (response) {
            response = aaiNormalizeRows(response);
            var err = aaiPayloadError(response);
            if (!err) {
                G_AaiSqlRows = response;
                $('#aaiTemplateTitle').text(templateName);
                aaiShowGridCard(true);
                $('#aaiDataTabContent').addClass('active');
                aaiBindBizsolFilterGrid(AAI_GRID_SQL);
                G_AaiSqlGridBound = true;
                if (G_AaiRows.length && !$('#' + AAI_GRID_ERP.bodyId + ' tr').length) {
                    aaiBindBizsolFilterGrid(AAI_GRID_ERP);
                }
            } else if (showMsg) {
                G_AaiSqlRows = [];
                aaiClearGrid(AAI_GRID_SQL);
                toastr.warning(err);
            }
        },
        error: function (xhr, status) {
            if (status === 'abort') return;
            aaiClearGrid(AAI_GRID_SQL);
            var msg = aaiAjaxErrorMsg(xhr, 'GetSqlTemplateData');
            if (xhr.status === 404) {
                msg = 'Application grid API not deployed. Add GetSqlTemplateData on API and run USP_AccountAppIntegration_GetTemplateData on SQL Server.';
            }
            if (showMsg) toastr.warning(msg);
        },
        complete: function (xhr, status) {
            if (AAI_SQL_XHR === xhr) AAI_SQL_XHR = null;
            if (status !== 'abort' && !AAI_GRID_XHR && !AAI_SQL_XHR) unblockUI();
        }
    });
}

function aaiAjaxErrorMsg(xhr, action) {
    var msg = 'Error in api/AccountAppIntegration/' + action;
    try {
        var j = JSON.parse(xhr.responseText);
        var r = Array.isArray(j) ? j[0] : j;
        if (r && (r.Msg || r.Message || r.title)) msg = r.Msg || r.Message || r.title;
    } catch (e) {
        var t = String(xhr.responseText || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (t) msg = t.substring(0, 300);
    }
    return msg;
}

function aaiClearGridDom(grid) {
    $('#' + grid.headerId + ', #' + grid.bodyId).empty();
    $('#' + grid.paginatorId).empty();
}

function aaiClearGrid(grid) {
    var st = aaiGridState(grid);
    st.setRows([]);
    aaiClearGridDom(grid);
    if (grid.id === 'erp') {
        G_AaiSelected.clear();
        aaiUpdateSelectedInfo();
    }
    if (grid.id === 'sql') G_AaiSqlGridBound = false;
    aaiRefreshSummaries();
    if (!G_AaiRows.length && !G_AaiSqlRows.length) aaiShowGridCard(false);
}

function aaiClearAllGrids() {
    G_AaiRows = [];
    G_AaiSqlRows = [];
    G_AaiSelected.clear();
    G_AaiSqlGridBound = false;
    aaiClearGrid(AAI_GRID_ERP);
    aaiClearGrid(AAI_GRID_SQL);
    aaiShowGridCard(false);
    aaiRefreshSummaries();
}

function aaiGridBodyEmpty(grid) {
    return !$('#' + grid.bodyId + ' tr').length;
}

function aaiBindSqlGridIfNeeded() {
    if (!G_AaiSqlRows.length) return;
    if (G_AaiSqlGridBound && !aaiGridBodyEmpty(AAI_GRID_SQL)) {
        aaiEnhanceGridUi(AAI_GRID_SQL);
        return;
    }
    aaiBindBizsolFilterGrid(AAI_GRID_SQL);
    G_AaiSqlGridBound = true;
}

function aaiSelectKey($chk) {
    var idx = $chk.attr('data-aai-idx');
    return idx != null && idx !== '' ? String(idx) : String($chk.val() || '');
}

function aaiRowFromCheckbox($chk, grid) {
    var rows = aaiGridState(grid).rows;
    var idx = parseInt($chk.attr('data-aai-idx'), 10);
    if (!isNaN(idx) && rows[idx]) return rows[idx];
    var code = String($chk.val() || '');
    return rows.find(function (r) { return String(r[AAI_KEY_COLUMN]) === code; });
}

const AAI_STATUS_COLUMN = 'Status Transfer';

function aaiReadStatusTransfer(row) {
    if (!row) return '';
    if (row[AAI_STATUS_COLUMN] != null && String(row[AAI_STATUS_COLUMN]).trim() !== '') {
        return String(row[AAI_STATUS_COLUMN]).trim();
    }
    var keys = ['StatusTransfer', 'statusTransfer', 'Status_Transfer'];
    for (var i = 0; i < keys.length; i++) {
        if (row[keys[i]] != null && String(row[keys[i]]).trim() !== '') {
            return String(row[keys[i]]).trim();
        }
    }
    return '';
}

function aaiIsPendingValue(raw) {
    return String(raw || '').trim().toLowerCase() === 'pending';
}

function aaiStatusForRow(row, grid) {
    if (grid.statusMode === 'sql') {
        var s = String(row.Status != null ? row.Status : row.status || '').trim().toLowerCase();
        if (s === 'failure' || s === 'fail' || s === 'error') return 'FAILURE';
        if (s === 'success' || s === 'ok' || s === 'y') return 'SUCCESS';
        return 'OK';
    }
    return aaiIsPendingValue(aaiReadStatusTransfer(row)) ? 'PENDING' : 'OK';
}

function aaiStatusFromCheckbox($chk, row, grid) {
    var attr = String($chk.attr('data-aai-status') || '').toUpperCase();
    if (attr === 'PENDING' || attr === 'OK') return attr;
    return aaiStatusForRow(row, grid);
}

function aaiClearRowPaint($tr) {
    $tr.removeClass('aai-status-transfer aai-status-pending aai-row-selected aai-sql-success aai-sql-failure');
    $tr.find('td').each(function () {
        this.style.removeProperty('background-color');
        this.style.removeProperty('color');
        this.style.removeProperty('box-shadow');
    });
}

function aaiPaintRowTr($tr, statusKey, selected, grid) {
    aaiClearRowPaint($tr);
    if (grid.statusMode === 'sql') {
        if (statusKey === 'FAILURE') $tr.addClass('aai-sql-failure');
        else if (statusKey === 'SUCCESS') $tr.addClass('aai-sql-success');
        else return;
    } else if (statusKey === 'PENDING') {
        $tr.addClass('aai-status-pending');
    } else {
        $tr.addClass('aai-status-transfer');
    }
    if (selected) $tr.addClass('aai-row-selected');
}

function aaiPreferColumns(keys, front) {
    var used = {};
    var out = [];
    front.forEach(function (k) {
        if (keys.indexOf(k) !== -1) {
            out.push(k);
            used[k] = 1;
        }
    });
    keys.forEach(function (k) {
        if (!used[k]) out.push(k);
    });
    return out;
}

function aaiColIndex(grid, names) {
    var found = -1;
    $('.webiz-aai-page #' + grid.headerId + ' tr th').each(function (i) {
        var label = ($(this).find('.filter-table-heading').text() || $(this).text() || '').trim();
        if (names.indexOf(label) !== -1) found = i;
    });
    return found;
}

function aaiDecorateGridCells(grid) {
    var statusNames = grid.id === 'sql'
        ? ['Status', 'status']
        : ['Status Transfer', 'StatusTransfer', 'Status_Transfer'];
    var statusIdx = aaiColIndex(grid, statusNames);
    var detailIdx = aaiColIndex(grid, ['StatusDetail', 'Status Detail', 'statusDetail']);

    $('.webiz-aai-page #' + grid.bodyId + ' tr').each(function () {
        var $tr = $(this);
        var $cells = $tr.children('td');
        if (statusIdx >= 0 && $cells.eq(statusIdx).length) {
            var $td = $cells.eq(statusIdx);
            var raw = ($td.find('.aai-badge').text() || $td.text() || '').trim();
            var low = raw.toLowerCase();
            var kind = 'neutral';
            if (low === 'failure' || low === 'fail' || low === 'error') kind = 'fail';
            else if (low === 'pending') kind = 'warn';
            else if (low === 'success' || low === 'ok' || low === 'y' || low.indexOf('transfer') !== -1) kind = 'ok';
            if (raw) $td.html('<span class="aai-badge aai-badge-' + kind + '">' + aaiEsc(raw) + '</span>');
        }
        var detail = '';
        if (detailIdx >= 0 && $cells.eq(detailIdx).length) {
            var $detail = $cells.eq(detailIdx);
            detail = ($detail.attr('data-aai-detail') || $detail.text() || '').trim();
            $detail.attr('data-aai-detail', detail).addClass('aai-detail-cell').attr('title', detail);
        }
        if (detail) $tr.attr('title', detail);
        $cells.each(function () {
            var text = $(this).text().trim();
            $(this).toggleClass('aai-na', text === 'NA' || text === 'N/A');
        });
    });
}

function aaiMapRowForGrid(row, idx, grid) {
    var code = row[AAI_KEY_COLUMN];
    var statusKey = aaiStatusForRow(row, grid);
    var mapped = {};
    if (grid.selectable) {
        mapped.Select = '<input type="checkbox" class="chkAaiRow" data-aai-grid="erp" data-aai-idx="' + idx + '" data-aai-status="'
            + aaiEsc(statusKey) + '" value="' + aaiEsc(String(code == null ? '' : code)) + '" title="Select" />';
    }
    mapped.__aaiIdx = idx;
    var keys = Object.keys(row);
    keys = grid.id === 'sql'
        ? aaiPreferColumns(keys, ['Status', 'StatusDetail', 'Status Detail'])
        : aaiPreferColumns(keys, ['Status Transfer', 'StatusTransfer', 'Status_Transfer']);
    keys.forEach(function (k) {
        var v = row[k];
        if (typeof v === 'number') {
            mapped[k] = v;
        } else if (aaiIsIsoDateValue(v)) {
            mapped[k] = aaiFormatCell(v);
        } else {
            mapped[k] = aaiEsc(aaiFormatCell(v));
        }
    });
    return mapped;
}

function aaiBuildFilterMeta(rawRow, grid) {
    var StringFilterColumn = [];
    var NumericFilterColumn = [];
    var DateFilterColumn = [];
    var ColumnAlignment = {};

    var hiddenPreview = aaiHiddenColumnList(grid);
    Object.keys(rawRow).forEach(function (k) {
        if (hiddenPreview.indexOf(k) !== -1) return;
        var v = rawRow[k];
        if (typeof v === 'number') {
            NumericFilterColumn.push(k);
            ColumnAlignment[k] = 'right';
        } else if (aaiIsIsoDateValue(v)) {
            DateFilterColumn.push(k);
        } else {
            StringFilterColumn.push(k);
        }
    });

    var hidden = aaiHiddenColumnList(grid);

    return {
        StringFilterColumn: StringFilterColumn,
        NumericFilterColumn: NumericFilterColumn,
        DateFilterColumn: DateFilterColumn,
        StringdoubleFilterColumn: [],
        hiddenColumns: hidden,
        ColumnAlignment: ColumnAlignment
    };
}

function aaiInstallFilterGridPaintHook() {
    if (window._aaiFilterGridPaintHook) return;
    window._aaiFilterGridPaintHook = true;

    var origPaginated = window.renderTableWithPagination;
    if (typeof origPaginated === 'function') {
        window.renderTableWithPagination = function (tableId, bodyId) {
            origPaginated.apply(this, arguments);
            if ($('.webiz-aai-page').length) {
                if (tableId === AAI_GRID_ERP.tableId && bodyId === AAI_GRID_ERP.bodyId) aaiEnhanceGridUi(AAI_GRID_ERP);
                if (tableId === AAI_GRID_SQL.tableId && bodyId === AAI_GRID_SQL.bodyId) aaiEnhanceGridUi(AAI_GRID_SQL);
            }
        };
    }

    var origRender = window.renderTable;
    if (typeof origRender === 'function') {
        window.renderTable = function (items, bodyId) {
            origRender.apply(this, arguments);
            if (bodyId === AAI_GRID_ERP.bodyId && $('.webiz-aai-page #aaiGridCard').is(':visible')) aaiEnhanceGridUi(AAI_GRID_ERP);
            if (bodyId === AAI_GRID_SQL.bodyId && $('.webiz-aai-page #aaiGridCard').is(':visible')) aaiEnhanceGridUi(AAI_GRID_SQL);
        };
    }
}

function aaiEnhanceGridUi(grid) {
    var $body = $('.webiz-aai-page #' + grid.bodyId);
    if (!$body.length) return;
    if (grid.selectable) {
        var $firstTh = $('.webiz-aai-page #' + grid.headerId + ' tr th').first();
        if ($firstTh.length) {
            $firstTh.html('<input type="checkbox" id="chkAaiSelectAllErp" title="Select All" />');
        }
        aaiRestoreCheckboxUi(grid);
    }
    aaiApplyRowStatusClasses(grid);
    aaiDecorateGridCells(grid);
}

function aaiBindBizsolFilterGrid(grid) {
    var rows = aaiGridState(grid).rows;
    if (!rows.length) {
        aaiClearGrid(grid);
        return;
    }
    aaiEnsurePerPageSize();

    var mappedRows = rows.map(function (row, idx) { return aaiMapRowForGrid(row, idx, grid); });
    var meta = aaiBuildFilterMeta(rows[0], grid);
    meta.ColumnAlignment.Select = 'center';
    meta.ColumnAlignment.__aaiIdx = 'left';

    var bound = false;
    if (typeof window.BizsolCustomFilterGrid !== 'undefined' &&
        typeof window.BizsolCustomFilterGrid.CreateDataTable === 'function') {
        try {
            window.BizsolCustomFilterGrid.CreateDataTable(
                grid.headerId,
                grid.bodyId,
                mappedRows,
                false,
                [],
                meta.StringFilterColumn,
                meta.NumericFilterColumn,
                meta.DateFilterColumn,
                meta.StringdoubleFilterColumn,
                meta.hiddenColumns,
                meta.ColumnAlignment,
                true
            );
            bound = $('#' + grid.bodyId + ' tr').length > 0;
        } catch (e) {
            bound = false;
        }
    }

    if (!bound) {
        aaiFallbackRenderGrid(grid, mappedRows, meta);
        aaiAttachPaginator(grid, mappedRows);
    } else if (!$('#' + grid.paginatorId + ' .paginator-btn').length) {
        aaiAttachPaginator(grid, mappedRows);
    }

    aaiFixPagination(grid.tableId, grid.bodyId, mappedRows);
    aaiEnhanceGridUi(grid);
    if (grid.id === 'sql') G_AaiSqlGridBound = true;
    if (grid.selectable) aaiUpdateSelectedInfo();
    aaiRefreshSummaries();
}

function aaiApplyRowStatusClasses(grid) {
    $('.webiz-aai-page #' + grid.bodyId + ' tr').each(function () {
        var $tr = $(this);
        if (grid.selectable) {
            var $chk = $tr.find('.chkAaiRow').first();
            if (!$chk.length) {
                aaiClearRowPaint($tr);
                return;
            }
            var row = aaiRowFromCheckbox($chk, grid);
            var st = aaiStatusFromCheckbox($chk, row, grid);
            var selKey = aaiSelectKey($chk);
            aaiPaintRowTr($tr, st, G_AaiSelected.has(selKey), grid);
        } else {
            var idx = aaiReadRowIdx($tr, grid);
            var row = !isNaN(idx) ? aaiGridState(grid).rows[idx] : null;
            if (!row) return;
            aaiPaintRowTr($tr, aaiStatusForRow(row, grid), false, grid);
        }
    });
}

function aaiRestoreCheckboxUi(grid) {
    $('.webiz-aai-page #' + grid.bodyId + ' .chkAaiRow').each(function () {
        var $chk = $(this);
        $chk.prop('checked', G_AaiSelected.has(aaiSelectKey($chk)));
    });
    aaiApplyRowStatusClasses(grid);
    aaiUpdateSelectedInfo();
}

function aaiUpdateSelectedInfo() {
    var total = G_AaiRows.length;
    var sel = G_AaiSelected.size;
    $('#aaiSelectedInfo').text('Selected : ' + sel + ' / ' + total);
    $('#aaiStatSelected').text(sel);
    var $chkAll = $('#chkAaiSelectAllErp');
    if ($chkAll.length) {
        $chkAll.prop('checked', total > 0 && sel === total);
    }
}

function aaiToggleAll(checked) {
    G_AaiSelected.clear();
    if (checked) {
        G_AaiRows.forEach(function (r, i) { G_AaiSelected.add(String(i)); });
    }
    aaiRestoreCheckboxUi(AAI_GRID_ERP);
}

function aaiToggleRow($chk) {
    var key = aaiSelectKey($chk);
    if ($chk.is(':checked')) G_AaiSelected.add(key);
    else G_AaiSelected.delete(key);
    var $tr = $chk.closest('tr');
    var row = aaiRowFromCheckbox($chk, AAI_GRID_ERP);
    var st = aaiStatusFromCheckbox($chk, row, AAI_GRID_ERP);
    aaiPaintRowTr($tr, st, $chk.is(':checked'), AAI_GRID_ERP);
    aaiUpdateSelectedInfo();
}

function aaiGetSelectedRows() {
    return G_AaiRows.filter(function (r, i) {
        return G_AaiSelected.has(String(i));
    });
}

function aaiGetSelectedCodes() {
    var codes = [];
    aaiGetSelectedRows().forEach(function (r) {
        var c = r[AAI_KEY_COLUMN];
        if (c != null && codes.indexOf(c) === -1) codes.push(c);
    });
    return codes;
}

function aaiSyncToSql() {
    var template = $('#ddlAaiTemplate').val();
    if (!template) { toastr.error('Please select Template.'); return; }

    var codes = aaiGetSelectedCodes();
    if (codes.length === 0) { toastr.error('Please select at least one record.'); return; }

    if (!aaiValidateDates()) return;

    var loginUserCode = parseInt(AAI_AUTH.UserMaster_Code) || 0;
    if (!loginUserCode) { toastr.error('Login user code not found. Please login again.'); return; }

    var payload = {
        Template: template,
        TemplateName: aaiTemplateName(),
        FromDate: aaiDmyToIso($('#txtAaiFromDate').val()),
        ToDate: aaiDmyToIso($('#txtAaiToDate').val()),
        Codes: codes.map(String),
        UserCode: loginUserCode,
        UserMaster_Code: loginUserCode
    };

    if (!confirm('Send ' + codes.length + ' record(s) to Application?')) return;

    var synced = false;
    blockUI();
    $.ajax({
        url: `${AAI_API}/SyncToSql`,
        type: 'POST',
        contentType: 'application/json',
        data: JSON.stringify(payload),
        dataType: 'json',
        beforeSend: aaiAuthHeader,
        success: function (response) {
            var r = Array.isArray(response) ? response[0] : null;
            if (r && r.Status === 'Y') {
                synced = true;
                var ins = Number(r.Inserted || 0), upd = Number(r.Updated || 0), skp = Number(r.Skipped || 0);
                if (ins === 0 && upd === 0 && skp > 0) {
                    toastr.info('Already transferred. ' + skp + ' record(s) are already up to date in SQL Server.');
                } else {
                    toastr.success(r.Msg || 'Synced successfully.');
                }
            } else {
                toastr.error((r && r.Msg) || 'Sync failed.');
            }
        },
        error: function (xhr) {
            toastr.error(aaiAjaxErrorMsg(xhr, 'SyncToSql'));
        },
        complete: function () {
            unblockUI();
            if (synced) aaiLoadGrid(false);
        }
    });
}

function aaiReset() {
    $('#ddlAaiTemplate').val('');
    $('#txtAaiFromDate').datepicker('update', aaiMonthStartDmy());
    $('#txtAaiToDate').datepicker('update', aaiTodayDmy());
    aaiApplyTemplateState();
    aaiClearAllGrids();
}

function aaiBindPaginatorEnhance(grid) {
    var sel = '.webiz-aai-page #' + grid.paginatorId + ' button, .webiz-aai-page #' + grid.paginatorId + ' select, .webiz-aai-page #' + grid.paginatorId + ' .pageSize';
    $(document).off('click.aaiPag_' + grid.id + ' change.aaiPag_' + grid.id, sel);
    $(document).on('click.aaiPag_' + grid.id + ' change.aaiPag_' + grid.id, sel, function () {
        setTimeout(function () { aaiEnhanceGridUi(grid); }, 0);
    });
}

/* ============================== init ============================== */
function aaiEnsureStatusColors() {
    var old = document.getElementById('aai-status-color-style');
    if (old) old.remove();
    var css = ''
        + '#layout-wrapper.esms-webiz.esms-profenna .page-content .webiz-aai-page #aai-table-erp tbody tr.aai-status-pending td{background:#fff4cc!important;color:#6b4e00!important;box-shadow:none!important;}'
        + '#layout-wrapper.esms-webiz.esms-profenna .page-content .webiz-aai-page #aai-table-sql tbody tr.aai-sql-failure td{background:#fde8e8!important;color:#9b1c1c!important;box-shadow:none!important;}'
        + '#layout-wrapper.esms-webiz.esms-profenna .page-content .webiz-aai-page #aai-table-erp tbody tr.aai-status-transfer td,'
        + '#layout-wrapper.esms-webiz.esms-profenna .page-content .webiz-aai-page #aai-table-sql tbody tr.aai-sql-success td{background:#e5f8ef!important;color:#145c38!important;box-shadow:none!important;}'
        + '#layout-wrapper.esms-webiz.esms-profenna .page-content .webiz-aai-page #aai-table-erp tbody tr.aai-status-pending td:first-child{box-shadow:inset 3px 0 0 #e0a100!important;}'
        + '#layout-wrapper.esms-webiz.esms-profenna .page-content .webiz-aai-page #aai-table-sql tbody tr.aai-sql-failure td:first-child{box-shadow:inset 3px 0 0 #dc2626!important;}'
        + '#layout-wrapper.esms-webiz.esms-profenna .page-content .webiz-aai-page .aai-badge-fail{background:#fff5f5!important;color:#b91c1c!important;border:1px solid #f0b4b4;}'
        + '#layout-wrapper.esms-webiz.esms-profenna .page-content .webiz-aai-page .aai-chip-red{background:#fde8e8!important;color:#9b1c1c!important;border-color:#f5c2c2!important;}'
        + '#layout-wrapper.esms-webiz.esms-profenna .page-content .webiz-aai-page #aai-table-erp tbody tr.aai-status-transfer td:first-child,'
        + '#layout-wrapper.esms-webiz.esms-profenna .page-content .webiz-aai-page #aai-table-sql tbody tr.aai-sql-success td:first-child{box-shadow:inset 3px 0 0 #1b9e75!important;}'
        + '#layout-wrapper.esms-webiz.esms-profenna .page-content .webiz-aai-page #btnAaiReset.btn-height{color:#fff!important;background:#dc2626!important;border:1px solid #b91c1c!important;}'
        + '#layout-wrapper.esms-webiz.esms-profenna .page-content .webiz-aai-page #btnAaiReset.btn-height:hover{color:#fff!important;background:#b91c1c!important;border-color:#991b1b!important;}'
        + '#layout-wrapper.esms-webiz.esms-profenna .page-content .webiz-aai-page .table-wrapper.fixed-height-table{height:auto!important;min-height:0!important;max-height:calc(100vh - 340px)!important;}'
        + '.webiz-aai-page .aai-hero{display:none!important;}'
        + '.webiz-aai-page #aaiFilterBar .form-control,.webiz-aai-page #aaiFilterBar .form-select{margin-bottom:0!important;height:40px!important;}'
        + '.webiz-aai-page .aai-filter-actions{display:flex!important;align-items:center!important;height:40px!important;}'
        + '#layout-wrapper .webiz-aai-page #btnAaiShow,#layout-wrapper .webiz-aai-page #btnAaiReset{height:40px!important;min-height:40px!important;}';
    var el = document.createElement('style');
    el.id = 'aai-status-color-style';
    el.appendChild(document.createTextNode(css));
    document.head.appendChild(el);
}

$(document).ready(function () {
    aaiEnsureStatusColors();
    $('#ERPHeading').text('Account App Integration');
    aaiEnsurePerPageSize();
    aaiInstallFilterGridPaintHook();
    aaiInitDatePickers();
    aaiLoadTemplates();
    aaiUpdateToolbarForTab();

    $('#ddlAaiTemplate').on('change', function () {
        aaiApplyTemplateState();
        aaiClearAllGrids();
    });

    $('#btnAaiShow').on('click', function () { aaiLoadGrid(true); });
    $('#btnAaiReset').on('click', aaiReset);
    $('#btnAaiSync').on('click', aaiSyncToSql);

    $('#aaiDataTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        aaiUpdateToolbarForTab();
        var pane = $(e.target).attr('data-bs-target');
        $('#aaiDataTabContent').addClass('active');
        if (pane === '#aaiTabSqlPane') {
            aaiBindSqlGridIfNeeded();
        } else if (pane === '#aaiTabErpPane') {
            if (G_AaiRows.length && aaiGridBodyEmpty(AAI_GRID_ERP)) {
                aaiBindBizsolFilterGrid(AAI_GRID_ERP);
            } else {
                aaiEnhanceGridUi(AAI_GRID_ERP);
            }
        }
    });

    $(document).on('change', '#chkAaiSelectAllErp', function () { aaiToggleAll($(this).is(':checked')); });
    $(document).on('change', '.webiz-aai-page .chkAaiRow', function () { aaiToggleRow($(this)); });

    $(document).on(
        'click',
        '.webiz-aai-page .filter-dropdown .btn, .webiz-aai-page .filter-dropdown-double .btn, .webiz-aai-page .filter-division .dropdown-item',
        function () {
            setTimeout(function () {
                aaiEnhanceGridUi(AAI_GRID_ERP);
                aaiEnhanceGridUi(AAI_GRID_SQL);
            }, 50);
        }
    );

    aaiBindPaginatorEnhance(AAI_GRID_ERP);
    aaiBindPaginatorEnhance(AAI_GRID_SQL);
});