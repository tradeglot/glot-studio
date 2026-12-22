// Where an address opens: in this window (the Studio and the app's own first page), in the person's
// browser (every other web address), or nowhere.
use tauri::Url;

#[derive(Debug, PartialEq)]
pub enum Target {
    Here,
    Browser,
    Nowhere,
}

/// True for the app's own first page (`splash/`), whose address differs per system.
fn is_app_page(url: &Url) -> bool {
    url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost")
}

/// Web and mail addresses may be handed to the system; `file:` and app schemes never are.
pub fn opens_outside(url: &Url) -> bool {
    matches!(url.scheme(), "https" | "http" | "mailto")
}

pub fn target(url: &Url, studio: &Url) -> Target {
    // `about:` and `blob:` are frames and files the Studio itself makes (extension sandboxes, exports).
    if url.origin() == studio.origin() || is_app_page(url) || matches!(url.scheme(), "about" | "blob") {
        Target::Here
    } else if opens_outside(url) {
        Target::Browser
    } else {
        Target::Nowhere
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_studio_stays_in_the_window() {
        let studio: Url = "https://studio.example/".parse().unwrap();
        let of = |u: &str| target(&u.parse().unwrap(), &studio);
        for u in ["https://studio.example/?a=1#trade/market", "tauri://localhost/", "http://tauri.localhost/", "about:srcdoc"] {
            assert_eq!(of(u), Target::Here, "{u}");
        }
        for u in [
            "https://id.example/auth/google/start",
            "https://studio.example.evil.test/",
            "http://studio.example/",
            "https://studio.example:8443/",
            "mailto:a@example.com",
        ] {
            assert_eq!(of(u), Target::Browser, "{u}");
        }
        for u in ["file:///etc/passwd", "intent://back", "javascript:alert(1)", "data:text/html,x"] {
            assert_eq!(of(u), Target::Nowhere, "{u}");
        }
    }
}
