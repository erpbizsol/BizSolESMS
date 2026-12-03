
// DocumentAttachment lives on the API project (AppBaseURL, e.g. https://localhost:7275), same as OrderMaster.
const AC_API = () => (sessionStorage.getItem('AppBaseURL') || '').replace(/\/+$/, '') + '/api/DocumentAttachment';
const AC_AUTH_RAW = () => sessionStorage.getItem('authKey');          // raw string -> 'Auth-Key' header
const AC_USER_CODE = () => {
    try { return (JSON.parse(AC_AUTH_RAW()) || {}).UserMaster_Code || 0; } catch (e) { return 0; }
};

function acAuthHeader(xhr) { xhr.setRequestHeader('Auth-Key', AC_AUTH_RAW()); }

function acIntOrZero(v) { return parseInt(String(v ?? 0), 10) || 0; }
function acStr(v) { return v != null && v !== undefined ? String(v) : ''; }

/** JSON call -> Promise(response) */
function acCallJson(type, url, body) {
    return new Promise(function (resolve, reject) {
        const opt = {
            url: url,
            type: type,
            dataType: 'json',
            beforeSend: acAuthHeader,
            success: function (response) { resolve(response); },
            error: function (xhr, status, err) { reject((xhr && xhr.responseText) || err || status || xhr); }
        };
        if (body !== undefined && body !== null && body !== '') {
            opt.contentType = 'application/json';
            opt.data = body;                 // already a JSON string
        }
        $.ajax(opt);
    });
}

/** Binary call (download) -> Promise(Blob) */
function acCallBlob(type, url) {
    return new Promise(function (resolve, reject) {
        $.ajax({
            url: url,
            type: type,
            xhrFields: { responseType: 'blob' },
            beforeSend: acAuthHeader,
            success: function (blob) { resolve(blob); },
            error: function (xhr, status, err) { reject(err || status || xhr); }
        });
    });
}

const AttachmentControlService = {
    /** GET api/DocumentAttachment/GetAllDocumentAttachment */
    GetAttachmentUploadFiles: function GetAttachmentUploadFiles(MasterTableName, MasterTableCode, DetailTableName, DetailTableCode) {
        const url = `${AC_API()}/GetAllDocumentAttachment`
            + `?MasterTableName=${encodeURIComponent(acStr(MasterTableName))}`
            + `&MasterTableCode=${acIntOrZero(MasterTableCode)}`
            + `&DetailTableName=${encodeURIComponent(acStr(DetailTableName))}`
            + `&DetailTableCode=${acIntOrZero(DetailTableCode)}`;
        return acCallJson('GET', url);
    },

    /** POST api/DocumentAttachment/DeleteDocumentMaster */
    DeleteImage: function DeleteImage(Code, ReasonForDelete) {
        const url = `${AC_API()}/DeleteDocumentMaster`
            + `?Code=${acIntOrZero(Code)}`
            + `&UserMaster_Code=${AC_USER_CODE()}`
            + `&ReasonForDelete=${encodeURIComponent(acStr(ReasonForDelete))}`;
        return acCallJson('POST', url);
    },

    /** GET api/DocumentAttachment/DownloadAllAttachment (zip blob) */
    DownloadAllAttachment: function DownloadAllAttachment(MasterTableName, MasterTableCode, DetailTableName, DetailTableCode) {
        const url = `${AC_API()}/DownloadAllAttachment`
            + `?MasterTableName=${encodeURIComponent(acStr(MasterTableName))}`
            + `&MasterTableCode=${acIntOrZero(MasterTableCode)}`
            + `&DetailTableName=${encodeURIComponent(acStr(DetailTableName))}`
            + `&DetailTableCode=${acIntOrZero(DetailTableCode)}`;
        return acCallBlob('GET', url);
    },

    /** POST api/DocumentAttachment/DeleteAllAttachment - remove all DocumentMaster rows for a master (+ optional detail scope). */
    DeleteAllAttachment: function DeleteAllAttachment(MasterTableName, MasterTableCode, DetailTableName, DetailTableCode) {
        const url = `${AC_API()}/DeleteAllAttachment`
            + `?MasterTableName=${encodeURIComponent(acStr(MasterTableName))}`
            + `&MasterTableCode=${acIntOrZero(MasterTableCode)}`
            + `&DetailTableName=${encodeURIComponent(acStr(DetailTableName))}`
            + `&DetailTableCode=${acIntOrZero(DetailTableCode)}`;
        return acCallJson('POST', url);
    },

    /** POST api/DocumentAttachment/SaveDocumentMaster  (PayLoadData = JSON string of TY_DocumentMaster[]) */
    SaveAttachment: function SaveAttachment(PayLoadData) {
        const url = `${AC_API()}/SaveDocumentMaster?UserMaster_Code=${AC_USER_CODE()}`;
        return acCallJson('POST', url, PayLoadData);
    },

    /** GET api/DocumentAttachment/ShowDocumentAttachment (file blob) */
    DownloadAttachment: function DownloadAttachment(DocumentMaster_Code) {
        const url = `${AC_API()}/ShowDocumentAttachment`
            + `?DocumentMaster_Code=${encodeURIComponent(acStr(DocumentMaster_Code))}&IsDownload=Y`;
        return acCallBlob('GET', url);
    }
};

export { AttachmentControlService };
