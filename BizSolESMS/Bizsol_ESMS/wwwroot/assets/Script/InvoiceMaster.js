var G_ItemConfig;
try {
    G_ItemConfig = JSON.parse(sessionStorage.getItem('ItemConfig'));
} catch (e) {
    G_ItemConfig = null;
}
if (!G_ItemConfig || !Array.isArray(G_ItemConfig)) {
    G_ItemConfig = [{}];
}
var authKeyData;
try {
    authKeyData = JSON.parse(sessionStorage.getItem('authKey'));
} catch (e) {
    authKeyData = {};
}

var FixParameter;
try {
    FixParameter = JSON.parse(sessionStorage.getItem('Fixparameter'));
} catch (e) {
    FixParameter = null;
}
var G_CompanyCode = (FixParameter && FixParameter[0] && FixParameter[0].CompanyCode != null) ? FixParameter[0].CompanyCode : '';
var UserMaster_Code = authKeyData.UserMaster_Code;
var UserType = authKeyData.UserType;
var UserModuleMaster_Code = 0;
const appBaseURL = sessionStorage.getItem('AppBaseURL');
const G_UserName = sessionStorage.getItem('UserName');

var G_InvoiceItemDetailCache = [];
var G_HsnMasterRows = [];
var G_PackedOrdersRaw = [];
var G_PrintSnapshots = {};
var G_BankMasterList = [];
var PRINT_OPTS_KEY = 'webiz_invoice_print_opts';
/** List HSNS for invoice lines (expects rows like api/Master/ShowHSNMaster: HSN Code, GST Rate, Code PK, IsActive). */
var API_HSN_MASTER_LIST = '/api/Master/ShowHSNMaster';
var API_INVOICE_MASTER_SAVE_DATA = '/api/OrderMaster/InvoiceMasterSaveData';
var API_GET_GST_PRINT = '/api/OrderMaster/GetGstInvoiceForPrint';
/** Same payload as invoice modal: InvoiceHeader[] + InvoiceLines[] */
var API_GET_INVOICE_GENERATE = '/api/OrderMaster/GetInvoiceGenerateData';
var API_PREFILL_INVOICE = '/api/OrderMaster/GetGstInvoicePrefill';
var API_GET_PENDING_INVOICE = '/api/OrderMaster/GetPendingDataForInvoice';
var API_UPDATE_INVOICE_CLIENT_ADDRESS = '/api/OrderMaster/UpdateInvoiceClientAddress';
var API_GET_INVOICE_CLIENT_TAX_MODE = '/api/OrderMaster/GetInvoiceClientTaxMode';
/** True when the client address state matches CompanyMaster state (via city). */
var G_InvSameState = false;
var G_InvClientState = '';
var G_InvClientStateSaved = false;
var G_InvSaveAfterAddress = false;
var G_CompanyStateName = '';
var G_InvCityRows = [];
var G_InvStateNames = [];
var G_InvTaxMastersReady = false;
var G_InvClientAddress = null;

var modalGenEl = null;
var modalPrintEl = null;
var bsModalGen = null;
var bsModalPrint = null;
var printOrderDispatchCode = null;
var G_InvModalCtx = null;
/** True while every invoice line has 0% disc — first non-zero entry applies to all lines. */
var G_InvDiscSyncFromZero = false;
function GetModuleMasterCodeForInvoice() {
    try {
        var Data = JSON.parse(sessionStorage.getItem('UserModuleMaster') || '[]');
        var result = Data.find(function (item) {
            var d = (item.ModuleDesp || '').toLowerCase();
            return d.indexOf('invoice') >= 0 && d.indexOf('gst') >= 0;
        });
        if (!result) {
            result = Data.find(function (item) { return (item.ModuleDesp || '') === 'Invoice (GST)'; });
        }
        if (!result) {
            result = Data.find(function (item) { return (item.ModuleDesp || '').indexOf('invoice') >= 0; });
        }
        if (result) {
            UserModuleMaster_Code = result.Code;
        }
    } catch (e) {
        UserModuleMaster_Code = 0;
    }
}
function invGetItemCodeHeader() {
    return (G_ItemConfig[0] && G_ItemConfig[0].ItemCodeHeader) ? G_ItemConfig[0].ItemCodeHeader : 'Item Code';
}
function invGetItemNameHeader() {
    return (G_ItemConfig[0] && G_ItemConfig[0].ItemNameHeader) ? G_ItemConfig[0].ItemNameHeader : 'Item Name';
}
function pad2(n) {
    return String(n).padStart(2, '0');
}
function todayYmd() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function todayDmy() {
    var d = new Date();
    return pad2(d.getDate()) + '-' + pad2(d.getMonth() + 1) + '-' + d.getFullYear();
}
function monthStartDmy() {
    var d = new Date();
    return pad2(1) + '-' + pad2(d.getMonth() + 1) + '-' + d.getFullYear();
}
function dateToYmd(d) {
    if (!d || isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function dateToDmy(d) {
    if (!d || isNaN(d.getTime())) return '';
    return pad2(d.getDate()) + '-' + pad2(d.getMonth() + 1) + '-' + d.getFullYear();
}
function parseApiDate(str) {
    if (str == null || str === '') return null;
    var s = String(str).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
        return new Date(s.slice(0, 10) + 'T12:00:00');
    }
    var m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (m) {
        return new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10), 12, 0, 0);
    }
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) {
        return new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10), 12, 0, 0);
    }
    m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})/i);
    if (m) {
        var months = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
        var mon = months[m[2].toLowerCase()];
        if (mon == null) mon = 0;
        return new Date(parseInt(m[3], 10), mon, parseInt(m[1], 10), 12, 0, 0);
    }
    var d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
}
function formatDateDmyFromApi(str) {
    var d = parseApiDate(str);
    if (!d) return '';
    return dateToDmy(d);
}
function invFormatDateForInvoiceApi(dateStr) {
    var s = (dateStr || '').trim();
    if (!s) return todayYmd();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    var d = parseApiDate(s);
    if (d && !isNaN(d.getTime())) return dateToYmd(d);
    return s;
}
function invUiDateToApiYmd(val) {
    var s = (val || '').trim();
    if (!s) return todayYmd();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    var d = parseApiDate(s);
    if (d && !isNaN(d.getTime())) return dateToYmd(d);
    return todayYmd();
}
function invAnyDateToPickerDmy(str) {
    var d = parseApiDate(str);
    return d && !isNaN(d.getTime()) ? dateToDmy(d) : todayDmy();
}
function getInvoiceListQueryParams() {
    var fromD = invFormatDateForInvoiceApi($('#txtInvFromDate').val());
    var toD = invFormatDateForInvoiceApi($('#txtInvToDate').val());
    var clientCode = ($('#ddlInvClientName').val() || '').trim();
    if (clientCode === '' || clientCode === '0') {
        clientCode = '0';
    }
    return {
        FromDate: fromD,
        ToDate: toD,
        ClientMaster_Code: clientCode
    };
}
function buildPendingInvoiceListUrl() {
    var p = getInvoiceListQueryParams();
    return appBaseURL + API_GET_PENDING_INVOICE
        + '?FromDate=' + encodeURIComponent(p.FromDate)
        + '&ToDate=' + encodeURIComponent(p.ToDate)
        + '&ClientMaster_Code=' + encodeURIComponent(p.ClientMaster_Code);
}
function formatMoney(n) {
    var x = Number(n);
    if (!isFinite(x)) x = 0;
    return x.toFixed(2);
}
function parseNum(v) {
    if (v == null || v === '' || v === 'NULL') return 0;
    var x = parseFloat(String(v).replace(/,/g, ''));
    return isFinite(x) ? x : 0;
}
function clientNextInvoiceNo() {
    var d = new Date();
    var r = String(Math.floor(Math.random() * 9000) + 1000);
    return 'INV/' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '/' + r;
}
function getBootstrapModal(el) {
    if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
        return bootstrap.Modal.getInstance(el) || new bootstrap.Modal(el);
    }
    return null;
}
function rowHsnDisplayCode(r) {
    return String(pickLineField(r || {}, ['HSN Code', 'HSNCode', 'HSN', 'HsnCode']) || '').trim();
}
function rowGstPctFromMasterRow(r) {
    var v = parseNum(pickLineField(r || {}, ['GST Rate', 'GSTRate', 'GSTPer', 'GST', 'IGST']));
    return isFinite(v) ? v : NaN;
}
function lookupGstPct(hsnCode) {
    var c = String(hsnCode || '').trim();
    if (!c) return null;
    var row = G_HsnMasterRows.find(function (h) { return String(h.code) === c; });
    return row ? row.gst : null;
}
function normalizeHsnMasterRowsFromApi(res) {
    if (!Array.isArray(res)) return [];
    var byCode = {};
    res.forEach(function (r) {
        var act = String(r.IsActive || 'Y').toUpperCase();
        if (r.IsActive != null && act !== 'Y') return;
        var code = rowHsnDisplayCode(r);
        if (!code) return;
        var g = rowGstPctFromMasterRow(r);
        if (!isFinite(g)) g = 18;
        byCode[code] = { code: code, gst: g };
    });
    return Object.keys(byCode).map(function (k) { return byCode[k]; });
}
function mergeHsnFromItems(items) {
    var map = {};
    (items || []).forEach(function (it) {
        var h = rowHsnDisplayCode(it) || String(it.HSNCode || it.HSN || it.HsnCode || '').trim();
        if (!h) return;
        var g = parseNum(
            pickLineField(it, ['GST Rate', 'GSTRate', 'GSTPer', 'GST']) || it.IGST || it.CGSTRate
        );
        if (!isFinite(g) || !(g >= 0)) g = map[h] || 18;
        map[h] = g;
    });
    var keys = Object.keys(map);
    keys.forEach(function (k) {
        if (!G_HsnMasterRows.some(function (r) { return String(r.code) === k; })) {
            G_HsnMasterRows.push({ code: k, gst: map[k] });
        }
    });
}
function loadItemDetailsForInvoice(callback) {
    $.ajax({
        url: appBaseURL + '/api/Master/GetItemDetails',
        type: 'GET',
        beforeSend: function (xhr) {
            xhr.setRequestHeader('Auth-Key', authKeyData);
        },
        success: function (response) {
            G_InvoiceItemDetailCache = Array.isArray(response) ? response : [];
            mergeHsnFromItems(G_InvoiceItemDetailCache);
            if (callback) callback();
        },
        error: function () {
            G_InvoiceItemDetailCache = [];
            if (callback) callback();
        }
    });
}
function loadHsnMasterFromApi(callback) {
    $.ajax({
        url: appBaseURL + API_HSN_MASTER_LIST,
        type: 'GET',
        beforeSend: function (xhr) {
            xhr.setRequestHeader('Auth-Key', authKeyData);
        },
        success: function (res) {
            if (Array.isArray(res) && res.length > 0) {
                G_HsnMasterRows = normalizeHsnMasterRowsFromApi(res);
            }
            mergeHsnFromItems(G_InvoiceItemDetailCache);
            if (callback) callback();
        },
        error: function () {
            mergeHsnFromItems(G_InvoiceItemDetailCache);
            if (callback) callback();
        }
    });
}
function getItemMetaByCode(itemCode) {
    var ic = String(itemCode || '').trim();
    if (!ic || !G_InvoiceItemDetailCache.length) return null;
    return G_InvoiceItemDetailCache.find(function (x) {
        return String(x.ItemCode || '').trim() === ic || String(x.ItemBarCode || '').trim() === ic;
    }) || null;
}
function loadInvoiceClientDropDown(callback) {
    $.ajax({
        url: appBaseURL + '/api/Master/GetAccountIsClientDropDown',
        type: 'GET',
        beforeSend: function (xhr) {
            xhr.setRequestHeader('Auth-Key', authKeyData);
        },
        success: function (response) {
            var $sel = $('#ddlInvClientName');
            if ($sel.length === 0) {
                if (callback) callback();
                return;
            }
            if ($sel.data('select2')) {
                $sel.select2('destroy');
            }
            var option = '<option value="">All clients</option>';
            if (Array.isArray(response) && response.length > 0) {
                $.each(response, function (key, val) {
                    var code = val.Code != null ? String(val.Code) : '';
                    var name = val.AccountName != null ? String(val.AccountName) : '';
                    option += '<option value="' + code + '">' + name + '</option>';
                });
            }
            $sel[0].innerHTML = option;
            $sel.select2({
                width: '100%',
                placeholder: 'All clients',
                allowClear: true
            });
            if (callback) callback();
        },
        error: function (xhr, status, error) {
            console.error('GetAccountIsClientDropDown', error);
            toastr.error('Unable to load client list.');
            if (callback) callback();
        }
    });
}
/** API sends "Yes"/"No"/"Cancel" (or Y/N/C); dropdown uses 'Y'/'N'/'C'. */
function normalizeIsInvoicedInDms(v) {
    var s = String(v == null ? '' : v).trim().toUpperCase();
    if (s === 'YES' || s === 'Y') return 'Y';
    if (s === 'CANCEL' || s === 'C') return 'C';
    return 'N';
}
function mapApiRowsToInvoiceModels(filteredApiRows) {
    return filteredApiRows.map(function (item, i) {
        var orderCode = item.Code != null ? String(item.Code) : '';
        var dispatchCode = item.D_Code != null ? String(item.D_Code) : '';
        var invRaw = item['Invoice No'] || item['InvoiceNo'] || item['GSTInvoiceNo'] || item['GST Invoice No'] || '';
        var invStr = String(invRaw || '').trim();
        var hasInv = invStr !== '' && invStr !== '—';
        return {
            __rowIndex: i,
            OrderMaster_Code: orderCode,
            DispatchMaster_Code: dispatchCode,
            orderNo: item['Order No'] || item.OrderNo || '',
            clientName: item['Client Name'] || item.AccountName || item.ClientName || '',
            packingNo: item['Challan No'] || item.ChallanNo || '',
            packedDateDmy: formatDateDmyFromApi(item['Dispatch Date'] || item['Packed Date'] || item.DispatchDate || ''),
            tdq: item.TDQ != null ? item.TDQ : (item['Order Qty'] != null ? item['Order Qty'] : ''),
            packedBy: item['Packed By'] || item.PackedBy || '—',
            invoiceNo: hasInv ? invStr : '',
            invoiceSaved: hasInv,
            clientType: String(item.ClientType || '').trim(),
            isInvoicedInDms: normalizeIsInvoicedInDms(item['Is Invoiced In DMS'] || item.IsInvoicedInDMS),
            vehicleNoList: item['Vehicle No'] || item.VehicleNo || '',
            rawApiRow: item
        };
    });
}
/** Y/N/C dropdown only for ClientType 'O'; other client types show a dash. Disabled until the invoice is generated. */
function buildIsInvoicedInDmsCell(o) {
    if (o.clientType === 'O') {
        var value = o.isInvoicedInDms;
        if (value !== 'Y' && value !== 'C') value = 'N';
        var code = escInvoiceOptAttr(o.OrderMaster_Code);
        var disabledAttr = o.invoiceSaved ? '' : ' disabled title="Generate the invoice first"';
        return '<select class="form-control form-control-sm IsInvoicedInDMS"' + disabledAttr + ' data-code="' + code + '" data-prev="' + value + '" data-dispatch="' + escInvoiceOptAttr(o.DispatchMaster_Code) + '">' +
            '<option value="Y"' + (value === 'Y' ? ' selected' : '') + '>Yes</option>' +
            '<option value="N"' + (value === 'N' ? ' selected' : '') + '>No</option>' +
            '<option value="C"' + (value === 'C' ? ' selected' : '') + '>Cancel</option>' +
            '</select>';
    }
    return '—';
}
var API_UPDATE_IS_INVOICED_IN_DMS = '/api/OrderMaster/UpdateIsInvoicedInDMS';
/** Server calls USP_Invoicegenerate with p_Mode = 'INVOICEDINDMS', p_DispatchMaster_Code, p_IsInvoicedInDMS. */
$(document).on('change', '.IsInvoicedInDMS', function () {
    var $sel = $(this);
    var dispatch = String($sel.data('dispatch') || '');
    var dispatchCode = parseInt(dispatch, 10) || 0;
    var val = $sel.val();
    var prev = $sel.data('prev') || (val === 'Y' ? 'N' : 'Y');

    var revert = function () {
        $sel.val(prev);
    };
    if (dispatchCode <= 0) {
        toastr.error('Dispatch code not found.');
        revert();
        return;
    }
    if (typeof blockUI === 'function') blockUI();
    $.ajax({
        url: appBaseURL + API_UPDATE_IS_INVOICED_IN_DMS +
            '?p_DispatchMaster_Code=' + encodeURIComponent(dispatchCode) +
            '&IsInvoicedInDMS=' + encodeURIComponent(val),
        type: 'POST',
        dataType: 'json',
        beforeSend: function (xhr) {
            xhr.setRequestHeader('Auth-Key', authKeyData);
        },
        success: function (response) {
            var row = Array.isArray(response) ? response[0] : response;
            if (row && (row.Status === 'Y' || row.status === 'Y')) {
                $sel.data('prev', val);
                (G_PackedOrdersRaw || []).forEach(function (r) {
                    if (String(r.D_Code) === dispatch) r['Is Invoiced In DMS'] = val;
                });
                toastr.success((row.Msg || row.msg || 'Data Updated Successfully') + '');
            } else {
                toastr.error((row && (row.Msg || row.msg)) || 'Update failed.');
                revert();
            }
        },
        error: function (xhr) {
            var msg = 'Update failed.';
            if (xhr.status === 404) msg = 'API not found. Implement ' + API_UPDATE_IS_INVOICED_IN_DMS + ' on server.';
            toastr.error(msg);
            revert();
        },
        complete: function () {
            if (typeof unblockUI === 'function') unblockUI();
        }


    });
});
function buildGridTableRows(models) {
    return models.map(function (o, i) {
        var d = o.DispatchMaster_Code;
        var esc = String(d).replace(/'/g, "\\'");
        var actionHtml = o.invoiceSaved
            ? '<button type="button" title="Print Invoice" class="btn btn-info btn-height" onclick="invoiceMasterOpenPrint(\'' + esc + '\')"><i class="fa-solid fa fa-download"></i></button>&nbsp;<button type="button" title="Edit Invoice" class="btn btn-primary btn-height" onclick="invoiceMasterOpenGenerate(\'' + esc + '\')"><i class="fa-solid fa-pencil"></i></button>'
            : '<button type="button" title="Generate Invoice" class="btn btn-primary btn-height" onclick="invoiceMasterOpenGenerate(\'' + esc + '\')"><i class="fa fa-plus" aria-hidden="true"></i></button>';

        return {
            OrderMaster_Code: o.OrderMaster_Code,
            DispatchMaster_Code: o.DispatchMaster_Code,
            InvoiceSaved: o.invoiceSaved ? 'Y' : 'N',
            'S.No': i + 1,
            'Order No': o.orderNo,
            'Client Name': o.clientName,
            'Packing No': o.packingNo,
            'Packed Date': o.packedDateDmy || '—',
            TDQ: o.tdq,
            'Packed By': o.packedBy,
            'Invoice No': o.invoiceNo || '—',
            'Is Invoiced In DMS': buildIsInvoicedInDmsCell(o),
            Action: actionHtml
        };
    });
}
function renderInvoiceMainGridFromModels(models) {
    var rows = buildGridTableRows(models);
    if (!rows.length) {
        $('#table-header').empty();
        $('#table-body').html('<tr><td class="text-center text-muted py-4" colspan="14">No packed orders match the filter.</td></tr>');
        $('#paginator-table').empty();
        return;
    }

    var StringFilterColumn = ['Order No', 'Client Name', 'Packing No', 'Packed By'];
    var NumericFilterColumn = ['TDQ'];
    var DateFilterColumn = ['Packed Date'];
    var StringdoubleFilterColumn = [];
    var HiddenColumns = ['OrderMaster_Code', 'DispatchMaster_Code', 'InvoiceSaved'];
    var ColumnAlignment = { TDQ: 'right', 'S.No': 'right' };

    BizsolCustomFilterGrid.CreateDataTable(
        'table-header',
        'table-body',
        rows,
        false,
        [],
        StringFilterColumn,
        NumericFilterColumn,
        DateFilterColumn,
        StringdoubleFilterColumn,
        HiddenColumns,
        ColumnAlignment,
        true
    );
}
function findModelByDispatchCode(dispatchCode) {
    var d = String(dispatchCode);
    var models = mapApiRowsToInvoiceModels(G_PackedOrdersRaw);
    return models.find(function (m) { return m.DispatchMaster_Code === d; });
}
function fetchPackedOrdersAndRender() {
    if (typeof blockUI === 'function') blockUI();
    $.ajax({
        url: buildPendingInvoiceListUrl(),
        type: 'GET',
        beforeSend: function (xhr) {
            xhr.setRequestHeader('Auth-Key', authKeyData);
        },
        success: function (response) {
            G_PackedOrdersRaw = Array.isArray(response) ? response : [];
            if (!G_PackedOrdersRaw.length) {
                toastr.error('Record not found...!');
            }
            renderInvoiceMainGridFromModels(mapApiRowsToInvoiceModels(G_PackedOrdersRaw));
        },
        error: function (xhr) {
            console.error('GetPendingDataForInvoice', xhr.status, xhr.responseText);
            G_PackedOrdersRaw = [];
            toastr.error('Unable to load packed orders.');
            $('#table-header').empty();
            $('#table-body').html('<tr><td class="text-center text-muted py-4" colspan="14">Failed to load data. Check API / network.</td></tr>');
            $('#paginator-table').empty();
        },
        complete: function () {
            if (typeof unblockUI === 'function') unblockUI();
        }
    });
}
function pickLineField(row, keys) {
    for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (row[k] != null && row[k] !== '') return row[k];
    }
    return '';
}
function mapOrderDetailLineToInvoiceLine(row) {
    var icKey = invGetItemCodeHeader();
    var inKey = invGetItemNameHeader();
    var itemCode = String(pickLineField(row, [icKey, 'Item Code', 'ItemCode']) || '');
    var itemName = String(pickLineField(row, [inKey, 'Item Name', 'ItemName']) || '');
    var qty = parseNum(pickLineField(row, ['Packing Qty', 'Scan Qty', 'Bal Qty', 'Ord Qty']));
    var mrp = parseNum(row['MRP']);
    var meta = getItemMetaByCode(itemCode);
    var hsn = String(
        pickLineField(row, ['HSN Code', 'HSNCode', 'HSN']) ||
        (meta ? (meta.HSNCode || meta.HSN || '') : '')
    ).trim();
    var gstFromMetaVal = meta ? parseNum(meta.GSTPer || meta.GSTRate || meta.IGST || meta.GST) : NaN;
    var lm = lookupGstPct(hsn);
    var gstPct = null;
    if (hsn) {
        if (lm !== null && !isNaN(lm)) gstPct = lm;
        else if (!isNaN(gstFromMetaVal) && gstFromMetaVal > 0) gstPct = gstFromMetaVal;
    }
    if (hsn && lookupGstPct(hsn) == null && !isNaN(gstFromMetaVal) && gstFromMetaVal > 0) {
        if (!G_HsnMasterRows.some(function (r) { return String(r.code) === hsn; })) {
            G_HsnMasterRows.push({ code: hsn, gst: gstFromMetaVal });
        }
    }
    return {
        itemCode: itemCode,
        itemName: itemName,
        qty: qty,
        mrp: mrp,
        basicRate: parseNum(pickLineField(row, ['Basic Rate', 'BasicRate', 'BASICRATE'])) || mrp,
        scanMrp: mrp,
        discPct: 0,
        hsn: hsn,
        gstPct: gstPct
    };
}
function mapInvoiceGenerateApiLineToInvoiceLine(row) {
    var itemCode = String(pickLineField(row, ['Item Code', 'ItemCode']) || '');
    var itemName = String(pickLineField(row, ['Item Name', 'ItemName']) || '');
    var qty = parseNum(row['Qty']);
    var mrp = parseNum(row['MRP']);
    var basicRate = parseNum(pickLineField(row, ['Basic Rate', 'BasicRate', 'BASICRATE']));
    var scanMrp = parseNum(pickLineField(row, ['Scan MRP', 'ScanMRP', 'SCANMRP']));
    if (!(scanMrp > 0) && mrp > 0) {
        scanMrp = mrp;
    }
    if (!(basicRate > 0)) basicRate = scanMrp > 0 ? scanMrp : mrp;
    var discPct = parseNum(
        row['DiscountPercent'] != null ? row['DiscountPercent'] : row['Discount']
    );
    var hsn = String(pickLineField(row, ['HSNCode', 'HSN Code', 'HSN']) || '').trim();
    var lm = lookupGstPct(hsn);
    var gstRow = parseNum(pickLineField(row, ['GST', 'GSTRate', 'GST Rate', 'GSTRATE']));
    var meta = getItemMetaByCode(itemCode);
    var gstMeta = meta ? parseNum(meta.GSTPer || meta.GSTRate || meta.IGST || meta.GST) : NaN;
    var gst = null;
    if (lm !== null && !isNaN(lm)) gst = lm;
    else if (gstRow > 0) gst = gstRow;
    else if (!isNaN(gstMeta) && gstMeta > 0) gst = gstMeta;
    if (hsn && lookupGstPct(hsn) == null && gst != null && !isNaN(gst)) {
        if (!G_HsnMasterRows.some(function (r) { return String(r.code) === hsn; })) {
            G_HsnMasterRows.push({ code: hsn, gst: gst });
        }
    }
    return {
        itemCode: itemCode,
        itemName: itemName,
        qty: qty,
        mrp: mrp,
        basicRate: basicRate,
        scanMrp: scanMrp,
        discPct: discPct,
        hsn: hsn,
        gstPct: gst
    };
}
function escInvoiceOptAttr(t) {
    return String(t)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;');
}
/** GST % for input at grid fill — only when line has HSN and a known rate (master / model); no blanket 18. */
function gstPercentForInvoiceLine(it) {
    var h = String(it.hsn || '').trim();
    if (!h) return '';
    var lm = lookupGstPct(h);
    if (lm !== null && !isNaN(lm)) return String(lm);
    if (it.gstPct == null || it.gstPct === '') return '';
    var g = parseNum(it.gstPct);
    return isFinite(g) && !isNaN(g) ? String(g) : '';
}
/** Searchable dropdown for HSN; first option prompts selection. gstHint fills orphan row rate when unknown in master (no default 18). */
function hsnOptionsHtml(selected, gstHintOpt) {
    var sel = String(selected || '').trim();
    var list = G_HsnMasterRows.slice().sort(function (a, b) {
        return String(a.code).localeCompare(String(b.code));
    });
    if (sel && !list.some(function (x) { return String(x.code) === sel; })) {
        var gOr = lookupGstPct(sel);
        if (gOr == null || isNaN(gOr)) {
            if (gstHintOpt != null && gstHintOpt !== '') {
                var ph = parseNum(gstHintOpt);
                if (isFinite(ph) && ph >= 0) gOr = ph;
            }
        }
        list.push({ code: sel, gst: gOr != null && !isNaN(gOr) ? gOr : 0 });
    }
    var opts =
        '<option value="">' +
        escInvoiceOptAttr('Select HSN') +
        '</option>' +
        list.map(function (h) {
            var v = escInvoiceOptAttr(h.code);
            return (
                '<option value="' +
                v +
                '"' +
                (String(h.code) === sel ? ' selected' : '') +
                '>' +
                escInvoiceOptAttr(h.code) +
                '</option>'
            );
        }).join('');
    return '<select class="form-select form-select-sm inv-hsn-select box_border">' + opts + '</select>';
}
/** Select2 inside modal — required for searchable HSN above backdrop. */
function destroyInvoiceLineHsnSelect2() {
    $('#tblInvoiceItemsBody .inv-hsn-select').each(function () {
        var $el = $(this);
        if ($el.data('select2')) {
            try {
                $el.select2('destroy');
            } catch (e1) {}
        }
    });
}
function initInvoiceLineHsnSelect2() {
    destroyInvoiceLineHsnSelect2();
    var $modal = $('#modalInvoiceGen');
    $('#tblInvoiceItemsBody .inv-hsn-select').each(function () {
        var $el = $(this);
        $el.select2({
            width: '100%',
            placeholder: 'Search HSN...',
            allowClear: true,
            dropdownParent: $modal.length ? $modal : $(document.body)
        });
    });
}
function invoiceExcludingGstOn() {
    return $('#chkExcludingGst').is(':checked');
}
function excludingGstStorageKey(dispatchCode) {
    return 'esmsInvExcludingGst:' + String(dispatchCode || '');
}
function readExcludingGstPref(dispatchCode) {
    if (!dispatchCode) return false;
    try {
        return localStorage.getItem(excludingGstStorageKey(dispatchCode)) === 'Y';
    } catch (e) {
        return false;
    }
}
function writeExcludingGstPref(dispatchCode, on) {
    if (!dispatchCode) return;
    try {
        localStorage.setItem(excludingGstStorageKey(dispatchCode), on ? 'Y' : 'N');
    } catch (e) { /* private mode */ }
}
/** Header flag wins when the API returns it; otherwise the last choice for this dispatch. */
function applyExcludingGstCheckbox(hdr, dispatchCode) {
    var raw = null;
    if (hdr) {
        if (hdr.ExcludingGST != null) raw = hdr.ExcludingGST;
        else if (hdr.ExcludingGst != null) raw = hdr.ExcludingGst;
        else if (hdr['Excluding GST'] != null) raw = hdr['Excluding GST'];
    }
    var on = false;
    if (raw != null && String(raw).trim() !== '') {
        var s = String(raw).trim().toUpperCase();
        on = s === 'Y' || s === 'YES' || s === 'TRUE' || s === '1';
    } else {
        on = readExcludingGstPref(dispatchCode);
    }
    $('#chkExcludingGst').prop('checked', on);
}
function recalcRow($tr) {
    var qty = parseNum($tr.find('.inv-qty').text());
    if (!(qty > 0)) qty = 1;
    var mrp = parseNum($tr.find('.inv-mrp').text());
    var basicRate = parseNum($tr.find('.inv-basic-rate').val());
    var discPct = parseNum($tr.find('.inv-disc-pct').val());
    /** Disc % is off list MRP when present; when MRP is 0, discount and tax use Basic Rate. */
    var discBase = mrp > 0 ? mrp : basicRate;
    var discAmtUnit = discBase * (discPct / 100);
    var taxableUnit = basicRate - discAmtUnit;
    var gstPct = effectiveLineGstPct($tr);
    if (!isFinite(gstPct) || isNaN(gstPct) || gstPct < 0) gstPct = 0;
    var excludingGst = invoiceExcludingGstOn();
    var taxAmtUnit = excludingGst ? 0 : (taxableUnit * (gstPct / 100));
    var lineDiscAmt = discAmtUnit * qty;
    var lineTaxAmt = taxAmtUnit * qty;
    /** Exclude GST checked: Amount is Basic Rate × Qty and tax is 0. Unchecked: (Basic Rate − discount + GST) × Qty. */
    var amount = excludingGst ? (basicRate * qty) : ((taxableUnit + taxAmtUnit) * qty);
    $tr.find('.inv-disc-amt').text(formatMoney(lineDiscAmt));
    $tr.find('.inv-tax-amt').text(formatMoney(lineTaxAmt));
    $tr.find('.inv-line-amt').text(formatMoney(amount));
    $tr.data('taxable', taxableUnit);
    return { taxable: taxableUnit, taxAmt: lineTaxAmt, amount: amount };
}
function recalcInvoiceTotal() {
    var sum = 0;
    $('#tblInvoiceItemsBody tr').each(function () {
        var r = recalcRow($(this));
        sum += r.amount;
    });
    $('#lblInvoiceTotal').text(formatMoney(sum));
}
function refreshInvoiceDiscSyncFromZeroFlag() {
    G_InvDiscSyncFromZero = true;
    $('#tblInvoiceItemsBody tr').each(function () {
        if (parseNum($(this).find('.inv-disc-pct').val()) !== 0) {
            G_InvDiscSyncFromZero = false;
            return false;
        }
    });
}
function maybeSyncInvoiceDiscPctFromZero($sourceInput) {
    if (!G_InvDiscSyncFromZero) return;
    var val = parseNum($sourceInput.val());
    if (val <= 0) return;
    $('#tblInvoiceItemsBody .inv-disc-pct').val(formatMoney(val));
    G_InvDiscSyncFromZero = false;
}
function applyPendingInvoiceDiscBulkSync() {
    if (!G_InvDiscSyncFromZero) return;
    var pendingVal = 0;
    $('#tblInvoiceItemsBody .inv-disc-pct').each(function () {
        var v = parseNum($(this).val());
        if (v > 0) {
            pendingVal = v;
            return false;
        }
    });
    if (pendingVal > 0) {
        $('#tblInvoiceItemsBody .inv-disc-pct').val(formatMoney(pendingVal));
        G_InvDiscSyncFromZero = false;
    }
}
function gstRateInputValue(n) {
    var x = Number(n);
    if (!isFinite(x)) return '';
    var rounded = Math.round(x * 100) / 100;
    if (Math.abs(rounded - Math.round(rounded)) < 0.001) return String(Math.round(rounded));
    return rounded.toFixed(2);
}
function gstSplitBoxHtml(inputClass, value) {
    return '<td class="text-end align-middle inv-gst-cell inv-csgst-col">' +
        '<div class="input-group inv-gst-wrap flex-nowrap">' +
        '<span class="input-group-text user-select-none" style="height:28px">%</span>' +
        '<input type="number" step="0.01" min="0" max="999.99" class="form-control form-control-sm text-end ' +
        inputClass + ' inv-line-input" value="' + escInvoiceOptAttr(value) + '" />' +
        '</div></td>';
}
function lineGstBase($tr) {
    var stored = $tr.data('gstBase');
    if (stored != null && stored !== '' && isFinite(parseNum(stored))) return parseNum(stored);
    var split = parseNum($tr.find('.inv-cgst-pct').val()) + parseNum($tr.find('.inv-sgst-pct').val());
    if (split > 0) return split;
    return parseNum($tr.find('.inv-gst').val());
}
function effectiveLineGstPct($tr) {
    if (G_InvSameState) {
        return parseNum($tr.find('.inv-cgst-pct').val()) + parseNum($tr.find('.inv-sgst-pct').val());
    }
    var gst = parseNum($tr.find('.inv-gst').val());
    return gst > 0 ? gst : lineGstBase($tr);
}
function syncLineTaxBoxes($tr) {
    var base = lineGstBase($tr);
    $tr.data('gstBase', base);
    G_InvSplitSync = true;
    if (G_InvSameState) {
        var half = gstRateInputValue(base / 2);
        $tr.find('.inv-gst').val('0').prop('readonly', true);
        $tr.find('.inv-cgst-pct').val(half);
        $tr.find('.inv-sgst-pct').val(half);
    } else {
        $tr.find('.inv-gst').val(base > 0 ? gstRateInputValue(base) : '').prop('readonly', false);
        $tr.find('.inv-cgst-pct').val('');
        $tr.find('.inv-sgst-pct').val('');
    }
    G_InvSplitSync = false;
}
function syncAllLinesToTaxMode() {
    $('#tblInvoiceItemsBody tr').each(function () {
        syncLineTaxBoxes($(this));
    });
    recalcInvoiceTotal();
}
var G_InvSplitSync = false;
function bindInvoiceItemEvents() {
    $('#tblInvoiceItemsBody').off('input change', '.inv-basic-rate, .inv-disc-pct, .inv-gst, .inv-cgst-pct, .inv-sgst-pct');
    $('#tblInvoiceItemsBody').on('input', '.inv-basic-rate', function () {
        recalcInvoiceTotal();
    });
    $('#tblInvoiceItemsBody').on('input', '.inv-gst', function () {
        var $tr = $(this).closest('tr');
        if (G_InvSplitSync) return;
        if (G_InvSameState) {
            syncLineTaxBoxes($tr);
        } else {
            $tr.data('gstBase', parseNum($(this).val()));
        }
        recalcInvoiceTotal();
    });
    $('#tblInvoiceItemsBody').on('input', '.inv-cgst-pct, .inv-sgst-pct', function () {
        var $tr = $(this).closest('tr');
        if (!G_InvSplitSync && G_InvSameState) {
            var sum = parseNum($tr.find('.inv-cgst-pct').val()) + parseNum($tr.find('.inv-sgst-pct').val());
            $tr.data('gstBase', sum);
            G_InvSplitSync = true;
            $tr.find('.inv-gst').val('0');
            G_InvSplitSync = false;
        }
        $tr.data('gstUserEdited', true);
        recalcInvoiceTotal();
    });
    $('#tblInvoiceItemsBody').off('input change.invDiscBulk', '.inv-disc-pct');
    $('#tblInvoiceItemsBody').on('input', '.inv-disc-pct', function () {
        recalcInvoiceTotal();
    });
    $('#tblInvoiceItemsBody').on('change.invDiscBulk', '.inv-disc-pct', function () {
        maybeSyncInvoiceDiscPctFromZero($(this));
        recalcInvoiceTotal();
    });
    $('#tblInvoiceItemsBody')
        .off('change.invHsn', '.inv-hsn-select')
        .on('change.invHsn', '.inv-hsn-select', function () {
            var $sel = $(this);
            var $tr = $sel.closest('tr');
            var newHsn = String($sel.val() || '').trim();
            if (!newHsn) {
                $tr.data('gstBase', 0);
                syncLineTaxBoxes($tr);
                $tr.data('gstUserEdited', false);
                recalcInvoiceTotal();
                return;
            }
            var gst = lookupGstPct(newHsn);
            if (gst === null || isNaN(gst)) {
                toastr.warning('No GST rate in HSN Master for ' + newHsn + '. Enter GST % manually.');
                $tr.data('gstBase', 0);
                $tr.data('gstUserEdited', true);
            } else {
                $tr.data('gstBase', gst);
                $tr.data('gstUserEdited', false);
            }
            syncLineTaxBoxes($tr);
            recalcInvoiceTotal();
        });
    $('#tblInvoiceItemsBody').off('change', '.inv-gst').on('change', '.inv-gst', function () {
        $(this).closest('tr').data('gstUserEdited', true);
    });
}
function tryPrefillInvoiceFields(dispatchCode) {
    $.ajax({
        url: appBaseURL + API_PREFILL_INVOICE + '?DispatchMaster_Code=' + encodeURIComponent(dispatchCode),
        type: 'GET',
        beforeSend: function (xhr) {
            xhr.setRequestHeader('Auth-Key', authKeyData);
        },
        success: function (res) {
            if (res && res.InvoiceNo) {
                $('#txtInvInvoiceNo').val(res.InvoiceNo);
            }
            if (res && res.InvoiceDate) {
                try {
                    $('#txtInvInvoiceDate').datepicker('update', invAnyDateToPickerDmy(res.InvoiceDate));
                } catch (e) {
                    $('#txtInvInvoiceDate').val(invAnyDateToPickerDmy(res.InvoiceDate));
                }
            }
        },
        error: function () { /* optional API */ }
    });
}
async function invoiceMasterOpenGenerate(dispatchCode) {
    const { hasPermission, msg } = await CheckOptionPermission('Generate Invoice', UserMaster_Code, UserModuleMaster_Code);
    if (hasPermission == false) {
        toastr.error(msg);
        return;
    }
    var rowModel = findModelByDispatchCode(dispatchCode);
    if (!rowModel) {
        toastr.error('Row not found. Apply filter and try again.');
        return;
    }

    G_InvModalCtx = {
        orderMasterCode: rowModel.OrderMaster_Code,
        dispatchMasterCode: rowModel.DispatchMaster_Code,
        orderNo: rowModel.orderNo,
        clientName: rowModel.clientName,
        packingNo: rowModel.packingNo
    };
    $('#chkExcludingGst').prop('checked', false);

    if (typeof blockUI === 'function') blockUI();
    $.ajax({
        url: appBaseURL + API_GET_INVOICE_GENERATE + '?DispatchMaster_Code=' + encodeURIComponent(dispatchCode),
        type: 'GET',
        contentType: 'application/json',
        dataType: 'json',
        beforeSend: function (xhr) {
            xhr.setRequestHeader('Auth-Key', authKeyData);
        },
        success: function (response) {
            var lines = [];
            var invoiceHdr = null;
            var invHeaders = response && (response.InvoiceHeader || response.invoiceHeader);
            var useInvoiceGenerateShape = Array.isArray(invHeaders) && invHeaders.length > 0;

            if (useInvoiceGenerateShape) {
                var hdr = invHeaders[0];
                invoiceHdr = hdr;
                var invMc = parseNum(hdr.InvoiceMaster_Code);
                if (invMc > 0) {
                    G_InvModalCtx.invoiceMasterCode = invMc;
                } else {
                    delete G_InvModalCtx.invoiceMasterCode;
                }

                $('#lblInvModalClient').text(hdr.ClientName || rowModel.clientName || '—');
                $('#txtInvVehicleNo').val(String(hdr.VehicleNo || rowModel.vehicleNoList || '').trim());
                if (hdr.InvoiceDate) {
                    try {
                        $('#txtInvInvoiceDate').datepicker('update', invAnyDateToPickerDmy(hdr.InvoiceDate));
                    } catch (e) {
                        $('#txtInvInvoiceDate').val(invAnyDateToPickerDmy(hdr.InvoiceDate));
                    }
                } else {
                    $('#txtInvInvoiceDate').datepicker('update', todayDmy());
                }
                if ((hdr.InvoiceNo || '').toString().trim()) {
                    $('#txtInvInvoiceNo').val(String(hdr.InvoiceNo).trim());
                } else {
                    $('#txtInvInvoiceNo').val(clientNextInvoiceNo());
                }
                $('#txtInvTerms').val(hdr.TermsAndconditions != null ? String(hdr.TermsAndconditions) : '');
                var existingBank = hdr.Bankdetails != null ? String(hdr.Bankdetails) : '';
                $('#txtInvBank').val(existingBank);
                applyInvoiceBankOnOpen(existingBank, !!(invMc > 0));

                G_InvModalCtx.packedBy = rowModel.packedBy || '—';
                G_InvModalCtx.upiId = String(hdr.UPIId || hdr.UPIID || hdr['UPI Id'] || '').trim();

                lines = (response.InvoiceLines || response.invoiceLines || [])
                    .map(mapInvoiceGenerateApiLineToInvoiceLine)
                    .filter(function (L) { return L.itemCode; });
            } else {
                if (!response || !response.OrderMaster || !response.OrderMaster.length) {
                    toastr.error('Order details not found.');
                    return;
                }
                delete G_InvModalCtx.invoiceMasterCode;
                var om = response.OrderMaster[0];
                G_InvModalCtx.orderMasterCode = String(om.Code || G_InvModalCtx.orderMasterCode || '');
                G_InvModalCtx.packedBy = om.PackedBy || rowModel.packedBy || '—';

                $('#lblInvModalClient').text(om.AccountName || rowModel.clientName || '—');
                $('#txtInvVehicleNo').val((rowModel.vehicleNoList || om.VehicleNo || '').toString());
                $('#txtInvInvoiceDate').datepicker('update', todayDmy());
                $('#txtInvInvoiceNo').val(clientNextInvoiceNo());
                $('#txtInvTerms').val('');
                $('#txtInvBank').val('');
                applyInvoiceBankOnOpen('', false);

                lines = (response.OrderDetial || response.OrderDetail || [])
                    .map(mapOrderDetailLineToInvoiceLine)
                    .filter(function (L) { return L.itemCode; });
            }

            if (!lines.length) {
                toastr.error('No line items for this dispatch.');
                return;
            }

            applyExcludingGstCheckbox(invoiceHdr, dispatchCode);

            var body = '';
            lines.forEach(function (it, idx) {
                var gstDisplayed = gstPercentForInvoiceLine(it);
                var scanInit = it.scanMrp != null && parseNum(it.scanMrp) > 0 ? parseNum(it.scanMrp) : parseNum(it.mrp);
                var discInit = it.discPct != null ? parseNum(it.discPct) : 0;
                body += '<tr data-idx="' + idx + '">';
                body +=
                    '<td class="inv-cell-readonly inv-item-code text-nowrap"><span class="d-inline-block text-truncate" style="max-width:11rem;">' +
                    String(it.itemCode || '') +
                    '</span></td>';
                body +=
                    '<td class="inv-cell-readonly inv-item-name"><span class="d-inline-block text-truncate" style="max-width:18rem;" title="' +
                    escInvoiceOptAttr(it.itemName) +
                    '">' +
                    String(it.itemName || '') +
                    '</span></td>';
                body += '<td class="inv-cell-readonly text-end inv-qty text-nowrap">' + it.qty + '</td>';
                body += '<td class="inv-cell-readonly text-end inv-mrp inv-mrp-col text-nowrap">' + formatMoney(it.mrp) + '</td>';
                body +=
                    '<td class="text-end align-middle"><input type="number" step="0.01" class="form-control form-control-sm text-end inv-basic-rate inv-line-input box_border" value="' +
                    formatMoney(it.basicRate) +
                    '" /></td>';
                body += '<td class="inv-cell-readonly text-end inv-scan-mrp text-nowrap">' + formatMoney(scanInit) + '</td>';
                body +=
                    '<td class="text-end align-middle"><input type="number" step="0.01" min="0" max="100" class="form-control form-control-sm text-end inv-disc-pct inv-line-input box_border" value="' +
                    formatMoney(discInit) +
                    '" /></td>';
                body += '<td class="inv-cell-readonly text-end inv-disc-amt text-nowrap">0.00</td>';
                body += '<td class="inv-hsn-cell align-middle">' + hsnOptionsHtml(it.hsn, it.gstPct) + '</td>';
                body +=
                    '<td class="text-end align-middle inv-gst-cell inv-gst-col">' +
                    '<div class="input-group inv-gst-wrap flex-nowrap">' +
                    '<span class="input-group-text user-select-none" style="height:28px">%</span>' +
                    '<input type="number" step="0.01" min="0" max="999.99" class="form-control form-control-sm text-end inv-gst inv-line-input" value="' +
                    gstDisplayed +
                    '" />' +
                    '</div>' +
                    '</td>';
                var splitShown = gstDisplayed === '' ? '' : gstRateInputValue(parseNum(gstDisplayed) / 2);
                body += gstSplitBoxHtml('inv-cgst-pct', splitShown);
                body += gstSplitBoxHtml('inv-sgst-pct', splitShown);
                body += '<td class="inv-cell-readonly text-end inv-tax-amt text-nowrap">0.00</td>';
                body +=
                    '<td class="inv-cell-readonly text-end inv-line-amt text-nowrap fw-semibold">' + '0.00' + '</td>';
                body += '</tr>';
            });
            $('#tblInvoiceItemsBody').html(body);
            bindInvoiceItemEvents();
            refreshInvoiceDiscSyncFromZeroFlag();
            initInvoiceLineHsnSelect2();
            $('#tblInvoiceItemsBody tr').each(function () {
                recalcRow($(this));
            });
            recalcInvoiceTotal();
            beginInvoiceClientTax(invoiceHdr, rowModel);

            if (!useInvoiceGenerateShape) {
                tryPrefillInvoiceFields(dispatchCode);
            }
            forceClearPageBlockers();
            if (modalGenEl && modalGenEl.parentElement && modalGenEl.parentElement !== document.body) {
                document.body.appendChild(modalGenEl);
            }
            if (bsModalGen) bsModalGen.show();
        },
        error: function (xhr) {
            console.error('GetOrderDetailsForDispatch', xhr.status, xhr.responseText);
            toastr.error('Unable to load order lines.');
        },
        complete: function () {
            forceClearPageBlockers();
        }
    });
}
function validateBeforeSave() {
    applyPendingInvoiceDiscBulkSync();
    recalcInvoiceTotal();
    var invDateStr = ($('#txtInvInvoiceDate').val() || '').trim();
    if (!invDateStr) {
        toastr.error('Invoice date is required.');
        return false;
    }
    var parsedInv = parseApiDate(invDateStr);
    if (!parsedInv || isNaN(parsedInv.getTime())) {
        toastr.error('Invoice date is invalid. Use DD-MM-YYYY.');
        return false;
    }
    var invNoStr = ($('#txtInvInvoiceNo').val() || '').trim();
    if (!invNoStr) {
        toastr.error('Invoice number is required.');
        return false;
    }
    if (!G_InvClientStateSaved || !String(G_InvClientState || '').trim()) {
        G_InvSaveAfterAddress = true;
        toastr.warning('This client has no saved state. Save City and State first. The invoice will save after that.');
        openInvoiceClientAddress();
        return false;
    }
    var ok = true;
    $('#tblInvoiceItemsBody tr').each(function () {
        var $tr = $(this);
        var basic = parseNum($tr.find('.inv-basic-rate').val());
        if (basic <= 0) ok = false;
        var d = parseNum($tr.find('.inv-disc-pct').val());
        if (d < 0 || d > 100) ok = false;
        var taxable = parseNum($tr.data('taxable'));
        if (taxable < 0) ok = false;
        var hsnLine = ($tr.find('.inv-hsn-select').val() || '').trim();
        if (!hsnLine) ok = false;
        var gstStr = ($tr.find('.inv-gst').val() || '').trim();
        var gstPct = gstStr === '' ? NaN : parseNum(gstStr);
        if (!isFinite(gstPct) || isNaN(gstPct) || gstPct < 0) ok = false;
    });
    if (!ok) {
        toastr.error(
            'Check lines: Basic Rate > 0, discount 0–100%, taxable not negative, each line needs HSN and GST %.'
        );
        return false;
    }
    return true;
}
function collectInvoiceJsonLinesForSave() {
    var lines = [];
    $('#tblInvoiceItemsBody tr').each(function () {
        var $tr = $(this);
        recalcRow($tr);
        var hsnRaw = ($tr.find('.inv-hsn-select').val() || '').trim();
        lines.push({
            itemCode: String($tr.find('.inv-item-code').text() || '').trim(),
            qty: parseNum($tr.find('.inv-qty').text()),
            mRP: parseNum($tr.find('.inv-mrp').text()),
            scanMRP: parseNum($tr.find('.inv-scan-mrp').text()),
            discountPercent: parseNum($tr.find('.inv-disc-pct').val()),
            discountAmount: parseNum($tr.find('.inv-disc-amt').text()),
            gSTRate: effectiveLineGstPct($tr),
            hSNCode: hsnRaw === '' ? 0 : hsnRaw,
            taxAmount: parseNum($tr.find('.inv-tax-amt').text()),
            amount: parseNum($tr.find('.inv-line-amt').text())
        });
    });
    return lines;
}
function buildClientSnapshotFromForm() {
    var lines = [];
    $('#tblInvoiceItemsBody tr').each(function () {
        var $tr = $(this);
        recalcRow($tr);
        lines.push({
            itemCode: $tr.find('.inv-item-code').text(),
            itemName: $tr.find('.inv-item-name').text(),
            qty: parseNum($tr.find('.inv-qty').text()),
            mrp: parseNum($tr.find('.inv-mrp').text()),
            basicRate: parseNum($tr.find('.inv-basic-rate').val()),
            scanMrp: parseNum($tr.find('.inv-scan-mrp').text()),
            discPct: parseNum($tr.find('.inv-disc-pct').val()),
            discAmt: parseNum($tr.find('.inv-disc-amt').text()),
            hsn: $tr.find('.inv-hsn-select').val(),
            gstPct: effectiveLineGstPct($tr),
            taxAmt: parseNum($tr.find('.inv-tax-amt').text()),
            amount: parseNum($tr.find('.inv-line-amt').text())
        });
    });
    return {
        clientName: $('#lblInvModalClient').text(),
        orderNo: G_InvModalCtx ? G_InvModalCtx.orderNo : '',
        packingNo: G_InvModalCtx ? G_InvModalCtx.packingNo : '',
        vehicleNo: $('#txtInvVehicleNo').val().trim(),
        invoiceDate: ($('#txtInvInvoiceDate').val() || '').trim(),
        invoiceNo: ($('#txtInvInvoiceNo').val() || '').trim(),
        terms: $('#txtInvTerms').val() || '',
        bank: $('#txtInvBank').val() || '',
        taxMode: G_InvSameState ? 'CGST_SGST' : 'IGST',
        placeOfSupply: G_InvClientState || '',
        lines: lines,
        total: parseNum($('#lblInvoiceTotal').text()),
        upiId: G_InvModalCtx ? String(G_InvModalCtx.upiId || '').trim() : ''
    };
}
function saveGstInvoice() {
    if (!validateBeforeSave() || !G_InvModalCtx) return;

    var uid = UserMaster_Code != null ? parseInt(String(UserMaster_Code), 10) : NaN;
    if (isNaN(uid) || uid <= 0) {
        toastr.error('User session invalid (UserMaster_Code). Sign in again.');
        return;
    }

    /** Matches API body: code, jsonHeader, jsonLines → USP_InvoiceMasterSaveData P_Code, p_jsonHeader, p_jsonLines. */
    var invoiceNo = ($('#txtInvInvoiceNo').val() || '').trim();
    var jsonHeader = {
        dispatchMaster_Code: parseInt(String(G_InvModalCtx.dispatchMasterCode), 10) || 0,
        invoiceNo: invoiceNo,
        invoiceDate: invUiDateToApiYmd($('#txtInvInvoiceDate').val()),
        vehicleNo: $('#txtInvVehicleNo').val().trim(),
        termsAndConditions: $('#txtInvTerms').val() || '',
        bankDetails: $('#txtInvBank').val() || '',
        excludingGST: invoiceExcludingGstOn() ? 'Y' : 'N'
    };
    if (G_InvModalCtx && G_InvModalCtx.dispatchMasterCode) {
        writeExcludingGstPref(G_InvModalCtx.dispatchMasterCode, invoiceExcludingGstOn());
    }

    var invCodeParsed = G_InvModalCtx.invoiceMasterCode != null
        ? parseInt(String(G_InvModalCtx.invoiceMasterCode), 10)
        : 0;
    var saveMasterCode = isFinite(invCodeParsed) && invCodeParsed > 0 ? invCodeParsed : 0;

    var payload = {
        code: saveMasterCode,
        jsonHeader: jsonHeader,
        jsonLines: collectInvoiceJsonLinesForSave()
    };

    var snapshot = buildClientSnapshotFromForm();
    snapshot.invoiceNo = invoiceNo;

    if (typeof blockUI === 'function') blockUI();
    $.ajax({
        url: appBaseURL + API_INVOICE_MASTER_SAVE_DATA + '?UserMaster_Code=' + encodeURIComponent(uid),
        type: 'POST',
        contentType: 'application/json',
        dataType: 'json',
        data: JSON.stringify(payload),
        beforeSend: function (xhr) {
            xhr.setRequestHeader('Auth-Key', authKeyData);
        },
        success: function (response) {
            var row = Array.isArray(response) ? response[0] : response;
            if (row && (row.Status === 'Y' || row.status === 'Y')) {
                if (row.InvoiceNo) {
                    snapshot.invoiceNo = row.InvoiceNo;
                    $('#txtInvInvoiceNo').val(row.InvoiceNo);
                }
                if (row.InvoiceMaster_Code != null && G_InvModalCtx) {
                    G_InvModalCtx.invoiceMasterCode = row.InvoiceMaster_Code;
                }
                if (G_InvModalCtx && G_InvModalCtx.upiId) {
                    snapshot.upiId = G_InvModalCtx.upiId;
                }
                toastr.success((row.Msg || row.msg || 'Invoice saved.') + '');
                G_PrintSnapshots[G_InvModalCtx.dispatchMasterCode] = snapshot;
                if (bsModalGen) bsModalGen.hide();
                fetchPackedOrdersAndRender();
            } else {
                toastr.error((row && (row.Msg || row.msg)) ? row.Msg || row.msg : 'Save failed.');
            }
        },
        error: function (xhr) {
            var msg = 'Save API failed. Implement ' + API_INVOICE_MASTER_SAVE_DATA + ' on server.';
            if (xhr.status === 404) {
                toastr.warning(msg);
            } else {
                try {
                    var j = JSON.parse(xhr.responseText);
                    if (j && j.message) msg = j.message;
                } catch (e) { /* ignore */ }
                toastr.error(msg);
            }
        },
        complete: function () {
            if (typeof unblockUI === 'function') unblockUI();
        }
    });
}
function initInvoiceDatePickers() {
    var common = {
        format: 'dd-mm-yyyy',
        autoclose: true,
        clearBtn: true,
        todayHighlight: true
    };
    $('#txtInvFromDate, #txtInvToDate, #txtInvInvoiceDate').datepicker(common);
    $('#txtInvFromDate').datepicker('setDate', monthStartDmy());
    $('#txtInvToDate').datepicker('setDate', todayDmy());
}

function invBankField(bank, key, altKey) {
    if (!bank) return '';
    var v = bank[key];
    if (v == null && altKey) v = bank[altKey];
    return v != null ? String(v).trim() : '';
}

function formatInvoiceBankDetails(bank) {
    if (!bank) return '';
    var name = invBankField(bank, 'Bank Name', 'BankName');
    var acNo = invBankField(bank, 'Account No', 'AccountNo');
    var ifsc = invBankField(bank, 'IFSC Code', 'IFSCCode');
    var branch = invBankField(bank, 'Branch', 'Branch');
    var type = invBankField(bank, 'Type', 'Type');
    var lines = [];
    if (name) lines.push(name);
    if (acNo) lines.push('ACCOUNT No-' + acNo);
    if (ifsc) lines.push('IFSC Code-' + ifsc);
    if (branch) lines.push('Branch-' + branch);
    if (type) lines.push('Type-' + type);
    return lines.join('\n');
}

function isDefaultBank(bank) {
    var d = invBankField(bank, 'Default Check', 'DefaultCheck');
    return d === 'Y' || d.toLowerCase() === 'yes';
}

function fillInvoiceBankDropdown() {
    var $ddl = $('#ddlInvBankName');
    if (!$ddl.length) return;
    var current = $ddl.val() || '';
    $ddl.empty().append('<option value="">Select Bank</option>');
    (G_BankMasterList || []).forEach(function (bank) {
        var code = bank.Code != null ? String(bank.Code) : '';
        var name = invBankField(bank, 'Bank Name', 'BankName');
        if (!code || !name) return;
        $ddl.append($('<option></option>').attr('value', code).text(name));
    });
    if (current && $ddl.find('option[value="' + current + '"]').length) {
        $ddl.val(current);
    }
}

function getBankByCode(code) {
    code = String(code || '');
    return (G_BankMasterList || []).find(function (b) { return String(b.Code) === code; }) || null;
}

function getDefaultBank() {
    return (G_BankMasterList || []).find(function (b) { return isDefaultBank(b); }) || null;
}

function applySelectedBankDetails() {
    var bank = getBankByCode($('#ddlInvBankName').val());
    if (!bank) {
        return;
    }
    $('#txtInvBank').val(formatInvoiceBankDetails(bank));
}

function applyInvoiceBankOnOpen(existingBankText, isExistingInvoice) {
    fillInvoiceBankDropdown();
    existingBankText = (existingBankText || '').trim();

    if (isExistingInvoice && existingBankText) {
        var matched = (G_BankMasterList || []).find(function (b) {
            var name = invBankField(b, 'Bank Name', 'BankName');
            return name && existingBankText.toUpperCase().indexOf(name.toUpperCase()) >= 0;
        });
        $('#ddlInvBankName').val(matched ? String(matched.Code) : '');
        return;
    }

    // New invoice: auto-fill default bank from Bank Master
    var defBank = getDefaultBank();
    if (defBank) {
        $('#ddlInvBankName').val(String(defBank.Code));
        $('#txtInvBank').val(formatInvoiceBankDetails(defBank));
    } else {
        $('#ddlInvBankName').val('');
        if (!existingBankText) {
            $('#txtInvBank').val('');
        }
    }
}

function loadBankMasterForInvoice(done) {
    $.ajax({
        url: `${appBaseURL}/api/Master/ShowBankMaster`,
        type: 'GET',
        beforeSend: function (xhr) {
            xhr.setRequestHeader('Auth-Key', authKeyData);
        },
        success: function (response) {
            G_BankMasterList = Array.isArray(response) ? response : [];
            fillInvoiceBankDropdown();
            if (typeof done === 'function') done();
        },
        error: function () {
            G_BankMasterList = [];
            fillInvoiceBankDropdown();
            if (typeof done === 'function') done();
        }
    });
}

function normInvState(value) {
    return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
}
function invRows(response) {
    if (Array.isArray(response)) return response;
    if (response && Array.isArray(response.data)) return response.data;
    if (response && Array.isArray(response.Data)) return response.Data;
    return [];
}
function invCityField(row, keys) {
    if (!row) return '';
    var i;
    for (i = 0; i < keys.length; i++) {
        if (row[keys[i]] != null && String(row[keys[i]]).trim() !== '') return String(row[keys[i]]).trim();
    }
    var rowKeys = Object.keys(row);
    for (i = 0; i < keys.length; i++) {
        var hint = String(keys[i]).toLowerCase().replace(/[\s_]/g, '');
        for (var k = 0; k < rowKeys.length; k++) {
            if (String(rowKeys[k]).toLowerCase().replace(/[\s_]/g, '') !== hint) continue;
            var value = row[rowKeys[k]];
            if (value != null && String(value).trim() !== '') return String(value).trim();
        }
    }
    return '';
}
function selectInvOption($el, value) {
    var want = String(value || '').trim().toLowerCase();
    if (!want) {
        $el.val('');
        return;
    }
    var found = '';
    $el.find('option').each(function () {
        if (found) return;
        if (String($(this).val() || '').trim().toLowerCase() === want) found = $(this).val();
    });
    $el.val(found || '');
}
function findInvCityRow(cityName) {
    var city = String(cityName || '').trim().toLowerCase();
    if (!city) return null;
    return (G_InvCityRows || []).find(function (row) {
        return invCityField(row, ['City Name', 'CityName']).toLowerCase() === city;
    }) || null;
}
function companyStateFromCityName(cityName) {
    var row = findInvCityRow(cityName);
    return row ? invCityField(row, ['State Name', 'StateName']) : '';
}
function companyStateFromCompany(company) {
    if (!company) return '';
    var byName = companyStateFromCityName(invCityField(company, ['City', 'City Name', 'CityName']));
    if (byName) return byName;
    var code = String(company.CityMaster_Code || company.CityCode || company.Code_City || '').trim();
    if (!code || code === '0') return '';
    var match = (G_InvCityRows || []).find(function (row) {
        return String(row.Code || row.CityMaster_Code || '') === code;
    });
    return match ? invCityField(match, ['State Name', 'StateName']) : '';
}
function firstPositiveCode(obj) {
    if (!obj) return 0;
    var keys = ['AccountMaster_Code', 'accountMaster_Code', 'ClientMaster_Code', 'clientMaster_Code', 'Account_Code'];
    for (var i = 0; i < keys.length; i++) {
        if (obj[keys[i]] == null || String(obj[keys[i]]).trim() === '') continue;
        var n = parseInt(obj[keys[i]], 10);
        if (n > 0) return n;
    }
    return 0;
}
function accountCodeFromClientName(name) {
    var n = String(name || '').trim().toLowerCase();
    if (!n || n === '—' || n === '-') return 0;
    var found = 0;
    $('#ddlInvClientName option').each(function () {
        if (found) return;
        if (String($(this).text() || '').trim().toLowerCase() === n) {
            found = parseInt($(this).val(), 10) || 0;
        }
    });
    return found;
}
function resolveInvoiceAccountCode(hdr, rowModel) {
    var code = firstPositiveCode(hdr)
        || firstPositiveCode(rowModel && rowModel.rawApiRow)
        || firstPositiveCode(rowModel);
    if (code > 0) return code;
    var name = (hdr && (hdr.ClientName || hdr.AccountName)) || (rowModel && rowModel.clientName) || $('#lblInvModalClient').text();
    return accountCodeFromClientName(name);
}
function applyInvoiceTaxMode(sameState) {
    G_InvSameState = !!sameState;
    var $modal = $('#modalInvoiceGen');
    $modal.toggleClass('inv-tax-intra', G_InvSameState);
    $modal.toggleClass('inv-tax-inter', !G_InvSameState);
    if (G_InvModalCtx && G_InvModalCtx.dispatchMasterCode) {
        try {
            sessionStorage.setItem(
                'esmsInvTaxMode:' + String(G_InvModalCtx.dispatchMasterCode),
                G_InvSameState ? 'CGST_SGST' : 'IGST'
            );
        } catch (e) { /* private mode */ }
    }
    if ($('#tblInvoiceItemsBody tr').length) syncAllLinesToTaxMode();
}
function refreshInvoiceTaxModeFromStates() {
    var clientState = normInvState(G_InvClientState);
    var companyState = normInvState(G_CompanyStateName);
    applyInvoiceTaxMode(!!clientState && !!companyState && clientState === companyState);
}
function applyInvoiceTaxModeRow(row, fallbackState) {
    if (!row) {
        refreshInvoiceTaxModeFromStates();
        return;
    }
    var clientState = String(row.ClientState || row.clientState || fallbackState || '').trim();
    var companyState = String(row.CompanyState || row.companyState || '').trim();
    if (clientState) G_InvClientState = clientState;
    if (companyState) G_CompanyStateName = companyState;
    var mode = String(row.TaxMode || row.taxMode || '').toUpperCase();
    if (mode === 'CGST_SGST' || mode === 'IGST') {
        applyInvoiceTaxMode(mode === 'CGST_SGST');
        return;
    }
    refreshInvoiceTaxModeFromStates();
}
function loadInvoiceClientTaxMode(done) {
    var code = G_InvModalCtx ? (parseInt(G_InvModalCtx.accountMasterCode, 10) || 0) : 0;
    var dispatch = G_InvModalCtx ? (parseInt(G_InvModalCtx.dispatchMasterCode, 10) || 0) : 0;
    if (!(code > 0) && !(dispatch > 0)) {
        refreshInvoiceTaxModeFromStates();
        if (typeof done === 'function') done();
        return;
    }
    $.ajax({
        url: appBaseURL + API_GET_INVOICE_CLIENT_TAX_MODE
            + '?AccountMaster_Code=' + encodeURIComponent(code)
            + '&DispatchMaster_Code=' + encodeURIComponent(dispatch),
        type: 'GET',
        dataType: 'json',
        beforeSend: function (xhr) { xhr.setRequestHeader('Auth-Key', authKeyData); },
        success: function (response) {
            var row = Array.isArray(response) ? response[0] : response;
            if (row && G_InvModalCtx) {
                var ac = parseInt(row.AccountMaster_Code || row.accountMaster_Code, 10);
                if (ac > 0) G_InvModalCtx.accountMasterCode = ac;
            }
            applyInvoiceTaxModeRow(row, G_InvClientState);
        },
        error: function () { refreshInvoiceTaxModeFromStates(); },
        complete: function () { if (typeof done === 'function') done(); }
    });
}
function invSelectOptions(names, placeholder, selected) {
    var options = '<option value="">' + placeholder + '</option>';
    var seen = {};
    var list = (names || []).slice().sort(function (a, b) { return a.localeCompare(b); });
    list.forEach(function (name) {
        var key = String(name || '').trim();
        if (!key || seen[key.toLowerCase()]) return;
        seen[key.toLowerCase()] = true;
        options += '<option value="' + escInvoiceOptAttr(key) + '">' + escInvoiceOptAttr(key) + '</option>';
    });
    var want = String(selected || '').trim();
    if (want && !seen[want.toLowerCase()]) {
        options += '<option value="' + escInvoiceOptAttr(want) + '">' + escInvoiceOptAttr(want) + '</option>';
    }
    return options;
}
function loadInvStateDropDown(done) {
    $.ajax({
        url: appBaseURL + '/api/Master/GetStateDropDown',
        type: 'GET',
        beforeSend: function (xhr) { xhr.setRequestHeader('Auth-Key', authKeyData); },
        success: function (response) {
            var names = [];
            invRows(response).forEach(function (item) {
                var name = String((item && (item.Name || item.name)) || '').trim();
                if (name) names.push(name);
            });
            G_InvStateNames = names;
        },
        error: function () { G_InvStateNames = []; },
        complete: function () { if (typeof done === 'function') done(); }
    });
}
function fillInvStateList(selected) {
    var names = (G_InvStateNames || []).slice();
    if (!names.length) {
        (G_InvCityRows || []).forEach(function (row) {
            var name = invCityField(row, ['State Name', 'StateName', 'State']);
            if (name) names.push(name);
        });
    }
    $('#txtInvAddrState').html(invSelectOptions(names, 'Select State', selected));
    selectInvOption($('#txtInvAddrState'), selected);
}
function fillInvCityListForState(stateName, selectedCity) {
    var state = String(stateName || '').trim().toLowerCase();
    var names = [];
    if (state) {
        (G_InvCityRows || []).forEach(function (row) {
            var rowState = invCityField(row, ['State Name', 'StateName', 'State']).toLowerCase();
            if (rowState !== state) return;
            var name = invCityField(row, ['City Name', 'CityName']);
            if (name) names.push(name);
        });
    }
    $('#txtInvAddrCity').html(invSelectOptions(names, 'Select City', state ? selectedCity : ''));
    selectInvOption($('#txtInvAddrCity'), state ? selectedCity : '');
}
function findInvCityRowForState(cityName, stateName) {
    var city = String(cityName || '').trim().toLowerCase();
    var state = String(stateName || '').trim().toLowerCase();
    if (!city) return null;
    return (G_InvCityRows || []).find(function (row) {
        if (invCityField(row, ['City Name', 'CityName']).toLowerCase() !== city) return false;
        if (state && invCityField(row, ['State Name', 'StateName', 'State']).toLowerCase() !== state) return false;
        return true;
    }) || null;
}
function onInvAddrStateChanged() {
    var stateName = $('#txtInvAddrState').val();
    function bindCities() {
        fillInvCityListForState(stateName, '');
        $('#txtInvAddrPin').val('');
    }
    if ((G_InvCityRows || []).length) {
        bindCities();
        return;
    }
    $.ajax({
        url: appBaseURL + '/api/Master/ShowCityMaster',
        type: 'GET',
        beforeSend: function (xhr) { xhr.setRequestHeader('Auth-Key', authKeyData); },
        success: function (response) { G_InvCityRows = invRows(response); },
        complete: bindCities
    });
}
function onInvAddrCityChanged() {
    var city = ($('#txtInvAddrCity').val() || '').trim();
    var state = ($('#txtInvAddrState').val() || '').trim();
    if (!city) {
        $('#txtInvAddrPin').val('');
        return;
    }
    var row = findInvCityRowForState(city, state) || findInvCityRow(city);
    if (!row) return;
    $('#txtInvAddrPin').val(invCityField(row, ['Pin Code', 'PIN', 'PinCode', 'Pincode']));
}
function applyInvAddressEditMode() {
    $('#modalInvClientAddress input, #modalInvClientAddress select')
        .prop('readonly', false)
        .prop('disabled', false)
        .removeClass('bg-light')
        .addClass('box_border');
}
function setInvoiceAddressFocusTrap(active) {
    var modalEl = document.getElementById('modalInvoiceGen');
    if (!modalEl || !window.bootstrap || !window.bootstrap.Modal) return;
    try {
        var inst = window.bootstrap.Modal.getInstance(modalEl);
        if (!inst || !inst._focustrap) return;
        if (active && typeof inst._focustrap.activate === 'function') inst._focustrap.activate();
        if (!active && typeof inst._focustrap.deactivate === 'function') inst._focustrap.deactivate();
    } catch (e) { /* invoice modal can stay open without the trap */ }
}
function ensureInvoiceTaxMasters(done) {
    if (G_InvTaxMastersReady) {
        if (typeof done === 'function') done();
        return;
    }
    if (ensureInvoiceTaxMasters._waiters) {
        ensureInvoiceTaxMasters._waiters.push(done);
        return;
    }
    ensureInvoiceTaxMasters._waiters = [done];
    var pending = 2;
    var companyRow = null;
    function finish() {
        pending -= 1;
        if (pending > 0) return;
        G_CompanyStateName = companyStateFromCompany(companyRow);
        G_InvTaxMastersReady = true;
        var waiters = ensureInvoiceTaxMasters._waiters || [];
        ensureInvoiceTaxMasters._waiters = null;
        waiters.forEach(function (fn) { if (typeof fn === 'function') fn(); });
    }
    $.ajax({
        url: appBaseURL + '/api/Master/ShowCityMaster',
        type: 'GET',
        beforeSend: function (xhr) { xhr.setRequestHeader('Auth-Key', authKeyData); },
        success: function (response) { G_InvCityRows = invRows(response); },
        error: function () { G_InvCityRows = []; },
        complete: finish
    });
    $.ajax({
        url: appBaseURL + '/api/Master/ShowCompanyMaster',
        type: 'GET',
        beforeSend: function (xhr) { xhr.setRequestHeader('Auth-Key', authKeyData); },
        success: function (response) {
            companyRow = Array.isArray(response) && response.length ? response[0] : null;
        },
        error: function () { companyRow = null; },
        complete: finish
    });
}
function pickClientAddressRow(addresses) {
    if (!Array.isArray(addresses) || !addresses.length) return null;
    return addresses[addresses.length - 1];
}
function fillInvAddressForm(address) {
    var row = address || {};
    $('#txtInvAddrLine1').val(row.AddressLine1 || row.addressLine1 || '');
    $('#txtInvAddrLine2').val(row.AddressLine2 || row.addressLine2 || '');
    var stateName = row.StateName || row.stateName || '';
    var cityName = row.CityName || row.City || row.cityName || '';
    if (!stateName && cityName) {
        var cityRow = findInvCityRow(cityName);
        if (cityRow) stateName = invCityField(cityRow, ['State Name', 'StateName', 'State']);
    }
    fillInvStateList(stateName);
    fillInvCityListForState(stateName, cityName);
    $('#txtInvAddrPin').val(row.PIN || row.PinCode || row.pin || '');
    $('#txtInvAddrGstin').val(row.GSTIN || row.gstin || '');
    $('#txtInvAddrMobile').val(row.MobileNo || row.mobileNo || '');
    $('#txtInvAddrEmail').val(row.EmailID || row.EmailId || row.emailID || '');
    applyInvAddressEditMode();
    if (!$('#txtInvAddrPin').val() && cityName) onInvAddrCityChanged();
}
function beginInvoiceClientTax(hdr, rowModel) {
    var code = resolveInvoiceAccountCode(hdr, rowModel);
    if (G_InvModalCtx) G_InvModalCtx.accountMasterCode = code;
    G_InvClientAddress = null;
    G_InvClientState = '';
    G_InvClientStateSaved = false;
    ensureInvoiceTaxMasters(function () {
        var pending = 1;
        if (code > 0) pending += 1;
        function finished() {
            pending -= 1;
            if (pending > 0) return;
        }
        loadInvoiceClientTaxMode(finished);
        if (!(code > 0)) return;
        $.ajax({
            url: appBaseURL + '/api/Master/ShowAccountMasterByCode?Code=' + encodeURIComponent(code),
            type: 'GET',
            beforeSend: function (xhr) { xhr.setRequestHeader('Auth-Key', authKeyData); },
            success: function (response) {
                var addresses = response && (response.AccountAddress || response.accountAddress);
                G_InvClientAddress = pickClientAddressRow(addresses);
                var st = G_InvClientAddress && (G_InvClientAddress.StateName || G_InvClientAddress.stateName);
                if (st && String(st).trim()) {
                    G_InvClientState = String(st).trim();
                    G_InvClientStateSaved = true;
                } else {
                    G_InvClientState = '';
                    G_InvClientStateSaved = false;
                }
            },
            complete: finished
        });
    });
}
function invAddrEmailOk(value) {
    return /^([a-zA-Z0-9_.+-])+@(([a-zA-Z0-9-])+\.)+([a-zA-Z0-9]{2,4})+$/.test(value);
}
function closeInvoiceClientAddress() {
    var el = document.getElementById('modalInvClientAddress');
    if (el) el.hidden = true;
    setInvoiceAddressFocusTrap(true);
}
function openInvoiceClientAddress() {
    var code = G_InvModalCtx && parseInt(G_InvModalCtx.accountMasterCode, 10);
    if (!(code > 0)) {
        toastr.error('Client code not found for this invoice.');
        return;
    }
    ensureInvoiceTaxMasters(function () {
        loadInvStateDropDown(function () {
            var el = document.getElementById('modalInvClientAddress');
            if (!el) return;
            if (el.parentElement !== document.body) document.body.appendChild(el);
            el.hidden = false;
            setInvoiceAddressFocusTrap(false);
            applyInvAddressEditMode();
            fillInvAddressForm(G_InvClientAddress);
            var line = document.getElementById('txtInvAddrLine1');
            if (line) line.focus();
        });
    });
}
function updateInvoiceClientAddress() {
    var code = G_InvModalCtx && parseInt(G_InvModalCtx.accountMasterCode, 10);
    if (!(code > 0)) {
        toastr.error('Client code not found for this invoice.');
        return;
    }
    var line1 = ($('#txtInvAddrLine1').val() || '').trim();
    var city = ($('#txtInvAddrCity').val() || '').trim();
    var state = ($('#txtInvAddrState').val() || '').trim();
    var pin = ($('#txtInvAddrPin').val() || '').trim();
    var gstin = ($('#txtInvAddrGstin').val() || '').trim().toUpperCase();
    var mobile = ($('#txtInvAddrMobile').val() || '').trim();
    var email = ($('#txtInvAddrEmail').val() || '').trim();
    if (!line1) {
        toastr.error('Please enter Address Line 1.');
        $('#txtInvAddrLine1').focus();
        return;
    }
    if (!state) {
        toastr.error('State is required.');
        $('#txtInvAddrState').focus();
        return;
    }
    if (mobile && !/^[6-9][0-9]{9}$/.test(mobile)) {
        toastr.error('Please enter a valid Mobile No.');
        $('#txtInvAddrMobile').focus();
        return;
    }
    if (email && !invAddrEmailOk(email)) {
        toastr.error('Please enter a valid Email Id.');
        $('#txtInvAddrEmail').focus();
        return;
    }
    $('#txtInvAddrGstin').val(gstin);
    var payload = {
        accountMaster_Code: code,
        jsonAddress: {
            addressLine1: line1,
            addressLine2: ($('#txtInvAddrLine2').val() || '').trim(),
            cityName: city,
            stateName: state,
            pin: pin,
            gstin: gstin,
            mobileNo: mobile,
            emailID: email,
            isDefault: 'N'
        }
    };
    var uid = UserMaster_Code != null ? parseInt(String(UserMaster_Code), 10) : 0;
    if (typeof blockUI === 'function') blockUI();
    $.ajax({
        url: appBaseURL + API_UPDATE_INVOICE_CLIENT_ADDRESS + '?UserMaster_Code=' + encodeURIComponent(uid),
        type: 'POST',
        contentType: 'application/json',
        dataType: 'json',
        data: JSON.stringify(payload),
        beforeSend: function (xhr) { xhr.setRequestHeader('Auth-Key', authKeyData); },
        success: function (response) {
            var row = Array.isArray(response) ? response[0] : response;
            if (row && (row.Status === 'Y' || row.status === 'Y')) {
                G_InvClientState = String(row.ClientState || row.clientState || state).trim();
                G_InvClientStateSaved = !!G_InvClientState;
                applyInvoiceTaxModeRow(row, state);
                G_InvClientAddress = {
                    AddressLine1: line1,
                    AddressLine2: payload.jsonAddress.addressLine2,
                    CityName: city,
                    StateName: G_InvClientState,
                    PIN: pin,
                    GSTIN: gstin,
                    MobileNo: mobile,
                    EmailID: email,
                    IsDefault: 'N'
                };
                toastr.success(row.Msg || row.msg || 'Address updated.');
                var continueInvoiceSave = G_InvSaveAfterAddress && G_InvClientStateSaved;
                G_InvSaveAfterAddress = false;
                closeInvoiceClientAddress();
                if (continueInvoiceSave) saveGstInvoice();
            } else {
                toastr.error((row && (row.Msg || row.msg)) ? (row.Msg || row.msg) : 'Address update failed.');
            }
        },
        error: function () {
            toastr.error('Address update failed. Run USP_UpdateInvoiceClientAddress on the API database.');
        },
        complete: function () {
            if (typeof unblockUI === 'function') unblockUI();
        }
    });
}
$(document).ready(function () {
    $('#ERPHeading').text('Invoice (GST)');
    GetModuleMasterCodeForInvoice();

    modalGenEl = document.getElementById('modalInvoiceGen');
    modalPrintEl = document.getElementById('modalPrintInvoice');
    bsModalGen = getBootstrapModal(modalGenEl);
    bsModalPrint = getBootstrapModal(modalPrintEl);

    initInvoiceDatePickers();

    loadBankMasterForInvoice(function () {
        loadInvoiceClientDropDown(function () {
            loadItemDetailsForInvoice(function () {
                loadHsnMasterFromApi(function () {
                    fetchPackedOrdersAndRender();
                });
            });
        });
    });

    $('#ddlInvBankName').on('change', function () {
        if (!$(this).val()) {
            return;
        }
        applySelectedBankDetails();
    });

    $('#btnInvApplyFilter').on('click', function () {
        fetchPackedOrdersAndRender();
    });

    $('#btnInvResetFilter').on('click', function () {
        $('#ddlInvClientName').val('').trigger('change');
        $('#txtInvFromDate').datepicker('update', monthStartDmy());
        $('#txtInvToDate').datepicker('update', todayDmy());
        fetchPackedOrdersAndRender();
    });

    $('#btnInvSave').on('click', saveGstInvoice);
    $('#btnInvClientAddress').on('click', openInvoiceClientAddress);
    $('#btnInvAddrUpdate').on('click', updateInvoiceClientAddress);
    $('#btnInvAddrClose, #btnInvAddrCancel').on('click', function () {
        G_InvSaveAfterAddress = false;
        closeInvoiceClientAddress();
    });
    $('#txtInvAddrState').on('change', onInvAddrStateChanged);
    $('#txtInvAddrCity').on('change', onInvAddrCityChanged);
    ensureInvoiceTaxMasters();

    $('#chkExcludingGst').on('change', function () {
        if (G_InvModalCtx && G_InvModalCtx.dispatchMasterCode) {
            writeExcludingGstPref(G_InvModalCtx.dispatchMasterCode, $(this).is(':checked'));
        }
        if ($('#tblInvoiceItemsBody tr').length) {
            recalcInvoiceTotal();
        }
    });

    if (typeof initInvoicePrintModal === 'function') {
        initInvoicePrintModal();
    }

    $('#modalInvoiceGen').on('shown.bs.modal', forceClearPageBlockers);
    $('#modalInvoiceGen').on('hidden.bs.modal', function () {
        forceClearPageBlockers();
        destroyInvoiceLineHsnSelect2();
    });

    window.invoiceMasterOpenGenerate = invoiceMasterOpenGenerate;
});
