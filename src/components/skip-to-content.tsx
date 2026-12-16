"use client";

export function SkipToContent() {
  return <a className="skip-link" href="#main-content" onClick={event => {
    const main = document.getElementById("main-content");
    if (!main) return;
    // Focus navigation must not overwrite a shared taste URL’s data fragment.
    event.preventDefault();
    main.focus({ preventScroll: true });
    main.scrollIntoView();
  }}>Skip to content</a>;
}
