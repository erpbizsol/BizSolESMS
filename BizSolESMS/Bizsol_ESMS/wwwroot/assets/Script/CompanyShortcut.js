// Global shortcut: Ctrl + A -> opens Create New Company page
// (inside a text box Ctrl + A still selects the text as usual; click outside the box first)
(function () {
    function handler(e) {
        if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
        if (e.code !== "KeyA" && (e.key || "").toLowerCase() !== "a") return;

        var el = document.activeElement;
        var tag = el && el.tagName ? el.tagName.toLowerCase() : "";
        if (tag === "input" || tag === "textarea" || (el && el.isContentEditable)) return;

        e.preventDefault();
        e.stopPropagation();
        window.location.href = "/CreateNewCompany/CreateNewCompany";
    }
    window.addEventListener("keydown", handler, true);
})();
