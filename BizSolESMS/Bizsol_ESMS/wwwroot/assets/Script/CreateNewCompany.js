const API = "/CreateNewCompany";
let sourceConnected = false;

function serverPayload() {
    return {
        host: $("#srcHost").val().trim(),
        port: Number($("#srcPort").val()),
        user: $("#srcUser").val().trim(),
        password: $("#srcPass").val()
    };
}

function post(action, data) {
    return $.ajax({
        url: API + "/" + action,
        type: "POST",
        contentType: "application/json",
        data: JSON.stringify(data)
    });
}

function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[c]);
}

function validateCompany() {
    const fields = [
        ["companyName", "Company Name"], ["companyCode", "Company Code"],
        ["databaseName", "Database Name"], ["mobile", "Mobile Number"],
        ["userId", "User ID"], ["userName", "User Name"],
        ["password", "Password"], ["confirmPassword", "Confirm Password"]
    ];
    for (const [id, name] of fields) {
        if (!$("#" + id).val().trim()) {
            alert(name + " is required.");
            $("#" + id).trigger("focus");
            return false;
        }
    }
    if (!/^[A-Za-z0-9_]{1,61}$/.test($("#databaseName").val().trim())) {
        alert("Database Name can contain only letters, numbers and underscore.");
        $("#databaseName").trigger("focus");
        return false;
    }
    if ($("#password").val() !== $("#confirmPassword").val()) {
        alert("Password and Confirm Password do not match.");
        return false;
    }
    return true;
}

function validateDatabase() {
    if (!sourceConnected) { alert("Please test the source server connection."); return false; }
    if (!$("#templateDatabase").val()) { alert("Please select a template database."); return false; }
    if ($(".table-check:checked").length === 0) { alert("Please select at least one table."); return false; }
    return true;
}

function testConnection() {
    const p = serverPayload();
    const status = $("#sourceStatus");
    if (!$("#sourceProfile").val().trim()) { alert("Please enter a server profile."); $("#sourceProfile").trigger("focus"); return; }
    const isIp = /^(\d{1,3}\.){3}\d{1,3}$/.test(p.host);
    const hostOk = isIp ? p.host.split(".").every(n => Number(n) <= 255) : /^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$/.test(p.host);
    if (!hostOk) { alert("Enter a valid Host / IP address."); $("#srcHost").trigger("focus"); return; }
    if (!Number.isInteger(p.port) || p.port < 1 || p.port > 65535) { alert("Port must be a number between 1 and 65535."); $("#srcPort").trigger("focus"); return; }
    if (!p.user) { alert("Username is required."); $("#srcUser").trigger("focus"); return; }
    if (!p.password) { alert("Password is required."); $("#srcPass").trigger("focus"); return; }

    status.html('<span class="text-primary"><span class="spinner-border spinner-border-sm me-1"></span> Testing connection...</span>');
    $("#btnTest").prop("disabled", true);
    post("TestConnection", p).done(res => {
        if (res.success) {
            sourceConnected = true;
            status.html('<span class="text-success"><i class="bi bi-check-circle-fill me-1"></i> Connection successful</span>');
            const opts = ['<option value="">Select template database</option>']
                .concat(res.databases.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`));
            $("#templateDatabase").prop("disabled", false).html(opts.join(""));
        } else {
            sourceConnected = false;
            status.html('<span class="text-danger"><i class="bi bi-x-circle-fill me-1"></i> ' + escapeHtml(res.message) + '</span>');
        }
    }).fail(() => {
        status.html('<span class="text-danger">Request failed.</span>');
    }).always(() => $("#btnTest").prop("disabled", false));
}

function loadTables() {
    if (!sourceConnected) { alert("Test the source server connection first."); return; }
    const db = $("#templateDatabase").val();
    if (!db) { alert("Select a template database."); return; }

    $("#tableList").html('<div class="text-center text-secondary p-4"><span class="spinner-border spinner-border-sm me-1"></span> Loading tables...</div>');
    post("GetTables", Object.assign(serverPayload(), { templateDatabase: db })).done(res => {
        if (!res.success) {
            $("#tableList").html('<div class="text-center text-danger p-4">' + escapeHtml(res.message) + '</div>');
            return;
        }
        if (!res.tables.length) {
            $("#tableList").html('<div class="text-center text-secondary p-4">No tables found.</div>');
        } else {
            $("#tableList").html(res.tables.map(t => `
                <label class="table-item d-flex align-items-center justify-content-between">
                    <span><input type="checkbox" class="form-check-input table-check me-2" value="${escapeHtml(t)}"> ${escapeHtml(t)}</span>
                    <span class="text-secondary small">TABLE</span>
                </label>`).join(""));
        }
        updateCount();
        buildReview();
    }).fail(() => $("#tableList").html('<div class="text-center text-danger p-4">Request failed.</div>'));
}

function selectAll(checked) {
    $(".table-item:visible .table-check").prop("checked", checked);
    updateCount();
    buildReview();
}

function updateCount() {
    $("#selectedCount").text($(".table-check:checked").length + " selected");
}

function filterTables() {
    const s = $("#tableSearch").val().toLowerCase();
    $(".table-item").each(function () {
        $(this).toggleClass("d-none", !$(this).text().toLowerCase().includes(s));
        $(this).toggleClass("d-flex", $(this).text().toLowerCase().includes(s));
    });
}

function buildReview() {
    const company = [
        ["Company Name", $("#companyName").val()],
        ["Company Code", $("#companyCode").val()],
        ["Database Name", fullDbName()],
        ["Address", $("#address").val() || "Not provided"]
    ];
    const user = [
        ["User ID", $("#userId").val()],
        ["User Name", $("#userName").val()],
        ["Mobile Number", $("#mobile").val()]
    ];
    const database = [
        ["Source Profile", $("#sourceProfile").val()],
        ["Source Server", $("#srcHost").val() + ":" + $("#srcPort").val() + " (" + $("#srcUser").val() + ")"],
        ["Template Database", $("#templateDatabase").val()],
        ["Copy Mode", "Schema + All Rows"]
    ];
    const render = rows => rows.map(r =>
        `<div class="summary-row"><span class="text-secondary">${r[0]}</span><strong class="text-end">${escapeHtml(r[1])}</strong></div>`).join("");

    $("#companySummary").html(render(company));
    $("#userSummary").html(render(user));
    $("#databaseSummary").html(render(database));
    const tables = $(".table-check:checked").map(function () { return this.value; }).get();
    $("#tableSummary").text(tables.length ? tables.join(", ") : "None (structure only, no data copied)");
}

function fullDbName() {
    return "WB_" + $("#databaseName").val().trim();
}

function startProvisioning() {
    if (!validateCompany() || !validateDatabase()) return;
    buildReview();

    const names = [
        "Validate company configuration",
        "Create destination database",
        "Copy database structure and selected table data",
        "Create administrator account",
        "Register company on central server"
    ];
    $("#progressSteps").html(names.map(n => `<div class="py-2 border-bottom">${n}</div>`).join(""));
    $("#progressFooter").hide();
    $("#finalStatus").html("");
    $("#progressBar").addClass("progress-bar-animated").removeClass("bg-danger bg-success").css("width", "20%");
    $("#progressTitle").text("Creating company...");
    $("#progressText").text("Please wait while the process runs.");

    const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById("progressModal"));
    modal.show();

    const useDoc = $("#useDoc").is(":checked");
    const payload = Object.assign(serverPayload(), {
        companyName: $("#companyName").val().trim(),
        companyCode: $("#companyCode").val().trim(),
        databaseName: fullDbName(),
        templateDatabase: $("#templateDatabase").val(),
        address: $("#address").val().trim(),
        adminUserId: $("#userId").val().trim(),
        adminUserName: $("#userName").val().trim(),
        adminPassword: $("#password").val(),
        adminMobile: $("#mobile").val().trim(),
        vpnSqlIpAddress: useDoc ? $("#vpnIp").val() : "",
        docAddress: useDoc ? $("#docAddress").val() : "",
        docUserId: useDoc ? $("#docUser").val() : "",
        docPassword: useDoc ? $("#docPass").val() : "",
        docLoginDatabase: useDoc ? $("#docDb").val() : "",
        docSqlPort: useDoc ? $("#docPort").val() : "",
        copyMode: $("input[name=copyMode]").val(),
        tables: $(".table-check:checked").map(function () { return this.value; }).get()
    });

    post("CreateCompany", payload).done(res => {
        const icons = { done: "bi-check-circle-fill text-success", error: "bi-x-circle-fill text-danger", skipped: "bi-dash-circle-fill text-warning" };
        (res.steps || []).forEach((s, i) => {
            $("#progressSteps div").eq(i).html(
                `<i class="bi ${icons[s.status] || ""} me-2"></i>${escapeHtml(s.name)}` +
                (s.message ? `<div class="text-secondary ms-4">${escapeHtml(s.message)}</div>` : ""));
        });
        $("#progressBar").removeClass("progress-bar-animated").css("width", "100%")
            .addClass(res.success ? "bg-success" : "bg-danger");
        $("#progressTitle").text(res.success ? "Completed" : "Failed");
        $("#progressText").text("");
        $("#finalStatus").html(`<div class="alert alert-${res.success ? "success" : "danger"}">${escapeHtml(res.message)}</div>`);
        $("#progressFooter").show();
    }).fail(xhr => {
        $("#progressBar").removeClass("progress-bar-animated").addClass("bg-danger").css("width", "100%");
        $("#progressTitle").text("Failed");
        $("#finalStatus").html('<div class="alert alert-danger">Request failed (' + xhr.status + ').</div>');
        $("#progressFooter").show();
    });
}

$(function () {
    // "WB_" is a fixed prefix shown beside the field; user types only the rest
    $("#databaseName").on("input", function () {
        const v = $(this).val().replace(/[^A-Za-z0-9_]/g, "");
        $(this).val(v);
        $("#dbNamePreview").text(fullDbName());
    });
    $("#btnTest").on("click", testConnection);
    $("#btnLoadTables").on("click", loadTables);
    $("#btnSelAll").on("click", () => selectAll(true));
    $("#btnClrAll").on("click", () => selectAll(false));
    $("#btnCreate").on("click", startProvisioning);
    $("#tableSearch").on("input", filterTables);

    $(document).on("change", ".table-check", function () { updateCount(); buildReview(); });
    $(document).on("input change", "input,select", buildReview);
    $("#srcHost,#srcPort,#srcUser,#srcPass").on("input", function () {
        sourceConnected = false;
        $("#sourceStatus").attr("class", "mt-3 small text-secondary").text("Not connected");
    });
    // stop browser autofill from filling Doc fields with saved SQL Server credentials
    $(".doc-field").on("focus", function () { $(this).prop("readonly", false); });
    setTimeout(() => $("#docRow input").val(""), 300);
    $("#useDoc").on("change", function () {
        $("#docRow").toggleClass("d-none", !this.checked);
        if (this.checked) setTimeout(() => $("#docRow input").val(""), 100);
    });
    buildReview();
});
