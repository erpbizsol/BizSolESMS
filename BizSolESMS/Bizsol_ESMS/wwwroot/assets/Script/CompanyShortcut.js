(function () {
    const currentUrl = window.location.href.toLowerCase();
    const baseUrl = currentUrl.includes('local')
        ? 'https://localhost:7072'
        : currentUrl.includes('test')
            ? 'https://web.bizsol.in/esmstest'
            : 'https://web.bizsol.in/esms';
    const API_URL = baseUrl + "/CreateNewCompany/CreateNewCompany";

    function handler(e) {
        // Ctrl + A shortcut
        if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;

        if (e.code !== "KeyA") return;

        const el = document.activeElement;
        const tag = el?.tagName?.toLowerCase() || "";

        // Ignore shortcut inside input fields, textareas, and editable elements
        if (
            tag === "input" ||
            tag === "textarea" ||
            tag === "select" ||
            el?.isContentEditable
        ) {
            return;
        }

        e.preventDefault();
        e.stopPropagation();

        // Redirect to Create New Company page
        window.location.href = API_URL;
    }

    window.addEventListener("keydown", handler, true);
})();