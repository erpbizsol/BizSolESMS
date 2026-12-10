// NOTE: Menu.js (layout) me bhi global `authKeyData` (raw string) hai - naam clash na ho isliye alag naam.
const AAI_AUTH_RAW = sessionStorage.getItem('authKey');          // raw string -> 'Auth-Key' header
let AAI_AUTH = {};                                               // parsed object -> UserMaster_Code etc.
try { AAI_AUTH = JSON.parse(AAI_AUTH_RAW) || {}; } catch (e) { AAI_AUTH = {}; }

const appBaseURL = sessionStorage.getItem('AppBaseURL');
const AAI_API = appBaseURL + '/api/AccountAppIntegration';

const AAI_KEY_COLUMN = 'Code';
/** Filter.js grid: ye columns dikhengi nahi; Select par filter nahi lagta */
const AAI_HIDDEN_COLUMNS = ['Code', 'AppConfigID'];

let G_AaiRows = [];
let G_AaiSelected = new Set();
let AAI_GRID_XHR = null;

/** Error row = sirf Status/Msg. View ki row me Status = 'N' ho to bhi grid dikhao. */
function aaiPayloadError(response) {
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
/** dd-mm-yyyy -> yyyy-mm-dd (API format) */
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

/* ============================== API 2 : grid data ============================== */
function aaiLoadGrid(showMsg) {
    var template = $('#ddlAaiTemplate').val();
    if (!template) {
        aaiClearGrid();
        if (showMsg) toastr.error('Please select Template.');
        return;
    }
    if (!aaiValidateDates()) return;

    var fromDate = aaiDmyToIso($('#txtAaiFromDate').val());
    var toDate = aaiDmyToIso($('#txtAaiToDate').val());

    if (AAI_GRID_XHR) AAI_GRID_XHR.abort();
    blockUI();
    AAI_GRID_XHR = $.ajax({
        url: `${AAI_API}/GetTemplateData?Template=${encodeURIComponent(template)}&FromDate=${fromDate}&ToDate=${toDate}`,
        type: 'GET',
        dataType: 'json',
        beforeSend: aaiAuthHeader,
        success: function (response) {
            var err = aaiPayloadError(response);
            if (!err) {
                G_AaiRows = response;
                G_AaiSelected.clear();
                $('#aaiTemplateTitle').text($('#ddlAaiTemplate option:selected').text());
                $('#aaiGridCard').show();
                aaiBindBizsolFilterGrid();
            } else {
                aaiClearGrid();
                toastr.error(err);
            }
        },
        error: function (xhr, status) {
            if (status === 'abort') return;
            aaiClearGrid();
            var msg = 'Error in api/AccountAppIntegration/GetTemplateData';
            try {
                var j = JSON.parse(xhr.responseText);
                var r = Array.isArray(j) ? j[0] : j;
                if (r && (r.Msg || r.Message || r.title)) msg = r.Msg || r.Message || r.title;
            } catch (e) {
                var t = String(xhr.responseText || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                if (t) msg = t.substring(0, 300);
            }
            toastr.error(msg);
        },
        complete: function (xhr, status) {
            if (AAI_GRID_XHR === xhr) AAI_GRID_XHR = null;
            if (status !== 'abort') unblockUI();
        }
    });
}

function aaiClearGrid() {
    G_AaiRows = [];
    G_AaiSelected.clear();
    $('#table-header, #table-body').empty();
    $('#paginator-table').empty();
    $('#aaiGridCard').hide();
    aaiUpdateSelectedInfo();
}

function aaiSelectKey($chk) {
    var idx = $chk.attr('data-aai-idx');
    return idx != null && idx !== '' ? String(idx) : String($chk.val() || '');
}

function aaiRowFromCheckbox($chk) {
    var idx = parseInt($chk.attr('data-aai-idx'), 10);
    if (!isNaN(idx) && G_AaiRows[idx]) return G_AaiRows[idx];
    var code = String($chk.val() || '');
    return G_AaiRows.find(function (r) { return String(r[AAI_KEY_COLUMN]) === code; });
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

/** Value = 'Pending' (case-insensitive) → red; else → light green */
function aaiIsPendingValue(raw) {
    return String(raw || '').trim().toLowerCase() === 'pending';
}

function aaiStatusForRow(row) {
    return aaiIsPendingValue(aaiReadStatusTransfer(row)) ? 'PENDING' : 'OK';
}

function aaiStatusFromCheckbox($chk, row) {
    var attr = String($chk.attr('data-aai-status') || '').toUpperCase();
    if (attr === 'PENDING' || attr === 'OK') return attr;
    return aaiStatusForRow(row);
}

function aaiClearRowPaint($tr) {
    $tr.removeClass('aai-status-transfer aai-status-pending aai-row-selected');
    $tr.find('td').each(function () {
        this.style.removeProperty('background-color');
        this.style.removeProperty('color');
        this.style.removeProperty('box-shadow');
    });
}

/** CSS + inline paint (Webiz striped table ke upar guaranteed) */
function aaiPaintRowTr($tr, statusKey, selected) {
    aaiClearRowPaint($tr);
    var bg = '';
    var color = '';
    var shadow = '';
    if (statusKey === 'PENDING') {
        $tr.addClass('aai-status-pending');
        bg = '#f8d7da';
        color = '#721c24';
    } else {
        $tr.addClass('aai-status-transfer');
        bg = '#d4edda';
        color = '#155724';
    }
    if (selected) {
        $tr.addClass('aai-row-selected');
        bg = '#e7f1ff';
        color = '#084298';
        shadow = 'inset 0 -2px 0 #0d6efd';
    }
    $tr.find('td').each(function () {
        this.style.setProperty('background-color', bg, 'important');
        this.style.setProperty('color', color, 'important');
        if (shadow) this.style.setProperty('box-shadow', shadow, 'important');
    });
}

function aaiMapRowForGrid(row, idx) {
    var code = row[AAI_KEY_COLUMN];
    var statusKey = aaiStatusForRow(row);
    var mapped = {
        Select: '<input type="checkbox" class="chkAaiRow" data-aai-idx="' + idx + '" data-aai-status="'
            + aaiEsc(statusKey) + '" value="' + aaiEsc(String(code == null ? '' : code)) + '" title="Select" />'
    };
    Object.keys(row).forEach(function (k) {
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

/** Column filter types for Filter.js — Code/AppConfigID hidden; baki sab par filter. */
function aaiBuildFilterMeta(rawRow) {
    var StringFilterColumn = [];
    var NumericFilterColumn = [];
    var DateFilterColumn = [];
    var ColumnAlignment = {};

    Object.keys(rawRow).forEach(function (k) {
        if (AAI_HIDDEN_COLUMNS.indexOf(k) !== -1) return;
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

    return {
        StringFilterColumn: StringFilterColumn,
        NumericFilterColumn: NumericFilterColumn,
        DateFilterColumn: DateFilterColumn,
        StringdoubleFilterColumn: [],
        hiddenColumns: AAI_HIDDEN_COLUMNS.slice(),
        ColumnAlignment: ColumnAlignment
    };
}

function aaiInstallFilterGridPaintHook() {
    if (window._aaiFilterGridPaintHook) return;
    window._aaiFilterGridPaintHook = true;

    var origPaginated = window.renderTableWithPagination;
    window.renderTableWithPagination = function (tableId, bodyId) {
        origPaginated.apply(this, arguments);
        if (tableId === 'table' && bodyId === 'table-body' && $('.webiz-aai-page').length) {
            aaiEnhanceGridUi();
        }
    };

    var origRender = window.renderTable;
    window.renderTable = function (items, bodyId) {
        origRender.apply(this, arguments);
        if (bodyId === 'table-body' && $('.webiz-aai-page #aaiGridCard').is(':visible')) {
            aaiEnhanceGridUi();
        }
    };
}

function aaiEnhanceGridUi() {
    if (!$('.webiz-aai-page #table-body').length) return;
    var $firstTh = $('.webiz-aai-page #table-header tr th').first();
    if ($firstTh.length) {
        $firstTh.html('<input type="checkbox" id="chkAaiSelectAll" title="Select All" />');
    }
    aaiRestoreCheckboxUi();
    aaiApplyRowStatusClasses();
}

/**
 * Grid sirf Filter.js (BizsolCustomFilterGrid.CreateDataTable) se bind hoti hai —
 * custom table HTML / aaiRenderGrid use nahi hota.
 */
function aaiBindBizsolFilterGrid() {
    if (typeof window.BizsolCustomFilterGrid === 'undefined' ||
        typeof window.renderTableHeader !== 'function') {
        toastr.error('Filter.js is not loaded. Please refresh the page.');
        return;
    }
    if (!G_AaiRows.length) {
        aaiClearGrid();
        return;
    }

    var updatedResponse = G_AaiRows.map(function (row, idx) { return aaiMapRowForGrid(row, idx); });
    var meta = aaiBuildFilterMeta(G_AaiRows[0]);

    BizsolCustomFilterGrid.CreateDataTable(
        'table-header',
        'table-body',
        updatedResponse,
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

    aaiEnhanceGridUi();
    aaiUpdateSelectedInfo();
}

function aaiApplyRowStatusClasses() {
    $('.webiz-aai-page #table-body tr').each(function () {
        var $tr = $(this);
        var $chk = $tr.find('.chkAaiRow').first();
        if (!$chk.length) {
            aaiClearRowPaint($tr);
            return;
        }
        var row = aaiRowFromCheckbox($chk);
        var st = aaiStatusFromCheckbox($chk, row);
        var selKey = aaiSelectKey($chk);
        aaiPaintRowTr($tr, st, G_AaiSelected.has(selKey));
    });
}

function aaiRestoreCheckboxUi() {
    $('.webiz-aai-page #table-body .chkAaiRow').each(function () {
        var $chk = $(this);
        $chk.prop('checked', G_AaiSelected.has(aaiSelectKey($chk)));
    });
    aaiApplyRowStatusClasses();
    aaiUpdateSelectedInfo();
}

/* ============================== selection ============================== */
function aaiUpdateSelectedInfo() {
    var total = G_AaiRows.length;
    var sel = G_AaiSelected.size;
    $('#aaiSelectedInfo').text('Selected : ' + sel + ' / ' + total);
    var $chkAll = $('#chkAaiSelectAll');
    if ($chkAll.length) {
        $chkAll.prop('checked', total > 0 && sel === total);
    }
}

function aaiToggleAll(checked) {
    G_AaiSelected.clear();
    if (checked) {
        G_AaiRows.forEach(function (r, i) { G_AaiSelected.add(String(i)); });
    }
    aaiRestoreCheckboxUi();
}

function aaiToggleRow($chk) {
    var key = aaiSelectKey($chk);
    if ($chk.is(':checked')) G_AaiSelected.add(key);
    else G_AaiSelected.delete(key);
    var $tr = $chk.closest('tr');
    var row = aaiRowFromCheckbox($chk);
    var st = aaiStatusFromCheckbox($chk, row);
    aaiPaintRowTr($tr, st, $chk.is(':checked'));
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

/* ============================== API 3 : send selected to SQL Server ============================== */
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
        TemplateName: ($('#ddlAaiTemplate option:selected').text() || '').trim(),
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
            var msg = 'Error in api/AccountAppIntegration/SyncToSql';
            try { var j = JSON.parse(xhr.responseText); if (j && j[0] && j[0].Msg) msg = j[0].Msg; } catch (e) { }
            toastr.error(msg);
        },
        complete: function () {
            unblockUI();
            if (synced) aaiLoadGrid(false);
        }
    });
}

/* ============================== reset ============================== */
function aaiReset() {
    $('#ddlAaiTemplate').val('');
    $('#txtAaiFromDate').datepicker('update', aaiMonthStartDmy());
    $('#txtAaiToDate').datepicker('update', aaiTodayDmy());
    aaiApplyTemplateState();
    aaiClearGrid();
}

/* ============================== init ============================== */
$(document).ready(function () {
    $('#ERPHeading').text('Account App Integration');
    aaiInstallFilterGridPaintHook();
    aaiInitDatePickers();
    aaiLoadTemplates();

    $('#ddlAaiTemplate').on('change', function () {
        aaiApplyTemplateState();
        aaiClearGrid();
    });

    $('#btnAaiShow').on('click', function () { aaiLoadGrid(true); });
    $('#btnAaiReset').on('click', aaiReset);
    $('#btnAaiSync').on('click', aaiSyncToSql);

    $(document).on('change', '#chkAaiSelectAll', function () { aaiToggleAll($(this).is(':checked')); });
    $(document).on('change', '.webiz-aai-page .chkAaiRow', function () { aaiToggleRow($(this)); });

    // Filter.js pagination / column filter ke baad checkbox + row colour dubara lagao
    $(document).on(
        'click change',
        '.webiz-aai-page #paginator-table button, .webiz-aai-page #paginator-table select, .webiz-aai-page #paginator-table .pageSize',
        function () { setTimeout(aaiEnhanceGridUi, 0); }
    );
    $(document).on(
        'click',
        '.webiz-aai-page .filter-dropdown .btn, .webiz-aai-page .filter-dropdown-double .btn, .webiz-aai-page .filter-division .dropdown-item',
        function () { setTimeout(aaiEnhanceGridUi, 50); }
    );
});