// Sign-in through the person's own browser (RFC 8252: loopback address plus PKCE). The browser page
// at TradeGlot ID asks "Sign in Glot Studio on this computer?" and answers to a listener here on
// 127.0.0.1. The page then swaps the code and the verifier for its own session cookie.
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicU64, Ordering};
use std::thread::sleep;
use std::time::{Duration, Instant};

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use sha2::{Digest, Sha256};
use url::Url;

const WAIT: Duration = Duration::from_secs(600);
/// The newest attempt; an older one stops waiting as soon as a new one starts.
static LATEST: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, serde::Serialize)]
pub struct SignedIn {
    code: String,
    verifier: String,
}

pub struct Attempt {
    listener: TcpListener,
    verifier: String,
    state: String,
    vietnamese: bool,
    number: u64,
}

fn random() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

impl Attempt {
    pub fn start(lang: &str) -> Result<Self, String> {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).map_err(|e| e.to_string())?;
        listener.set_nonblocking(true).map_err(|e| e.to_string())?;
        Ok(Self {
            listener,
            verifier: random()?,
            state: random()?,
            vietnamese: lang == "vi",
            number: LATEST.fetch_add(1, Ordering::SeqCst) + 1,
        })
    }

    fn port(&self) -> u16 {
        self.listener.local_addr().map_or(0, |a| a.port())
    }

    /// The address to open in the browser. The verifier is not in it, only its hash.
    pub fn url(&self, page: &str) -> String {
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(&self.verifier));
        let mut url = Url::parse(page).expect("sign-in address");
        url.query_pairs_mut()
            .append_pair("challenge", &challenge)
            .append_pair("state", &self.state)
            .append_pair("port", &self.port().to_string())
            .append_pair("lang", if self.vietnamese { "vi" } else { "en" });
        url.into()
    }

    /// Waits for the browser's answer: the code, or "cancelled", "replaced" or "timeout".
    pub fn wait(self) -> Result<SignedIn, String> {
        let until = Instant::now() + WAIT;
        while Instant::now() < until {
            if LATEST.load(Ordering::SeqCst) != self.number {
                return Err("replaced".into());
            }
            match self.listener.accept() {
                Ok((stream, _)) => {
                    if let Some(answer) = self.answer(stream) {
                        return answer.map(|code| SignedIn { code, verifier: self.verifier });
                    }
                }
                Err(_) => sleep(Duration::from_millis(150)),
            }
        }
        Err("timeout".into())
    }

    /// Reads one request; None when it is not the answer to this attempt (any page can call here).
    fn answer(&self, stream: TcpStream) -> Option<Result<String, String>> {
        stream.set_nonblocking(false).ok()?;
        stream.set_read_timeout(Some(Duration::from_secs(3))).ok()?;
        let mut line = String::new();
        BufReader::new((&stream).take(8192)).read_line(&mut line).ok()?;
        let found = self.read(&line);
        let page = match &found {
            None => None,
            Some(Ok(_)) => Some(self.page(true)),
            Some(Err(_)) => Some(self.page(false)),
        };
        let (status, body) = page.map_or(("404 Not Found", String::new()), |p| ("200 OK", p));
        let _ = write!(
            &stream,
            "HTTP/1.1 {status}\r\ncontent-type: text/html; charset=utf-8\r\ncontent-length: {}\r\ncache-control: no-store\r\nreferrer-policy: no-referrer\r\nconnection: close\r\n\r\n{body}",
            body.len()
        );
        found
    }

    fn read(&self, line: &str) -> Option<Result<String, String>> {
        let path = line.strip_prefix("GET ")?.split(' ').next()?;
        let url = Url::parse("http://127.0.0.1").ok()?.join(path).ok()?;
        let get = |k: &str| url.query_pairs().find(|(n, _)| n == k).map(|(_, v)| v.into_owned());
        if url.path() != "/signed-in" || get("state")? != self.state {
            return None;
        }
        Some(get("code").ok_or_else(|| "cancelled".into()))
    }

    fn page(&self, ok: bool) -> String {
        let (lang, title, body) = match (self.vietnamese, ok) {
            (true, true) => ("vi", "Đã đăng nhập", "Quay lại app Glot Studio. Bạn có thể đóng trang này."),
            (true, false) => ("vi", "Chưa đăng nhập", "Bạn đã hủy. Bạn có thể đóng trang này."),
            (false, true) => ("en", "Signed in", "Go back to the Glot Studio app. You can close this page."),
            (false, false) => ("en", "Not signed in", "You cancelled. You can close this page."),
        };
        format!(
            "<!doctype html><html lang=\"{lang}\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><meta name=\"color-scheme\" content=\"light dark\"><title>{title} · Glot Studio</title><body style=\"font:16px/1.6 system-ui,sans-serif;max-width:420px;margin:80px auto;padding:0 24px;text-align:center\"><h1 style=\"font-size:22px\">{title}</h1><p>{body}</p></body></html>"
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The browser: sends one request to the listener and returns the status line.
    fn browse(port: u16, path: &str) -> String {
        let mut s = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        write!(s, "GET {path} HTTP/1.1\r\nhost: 127.0.0.1\r\n\r\n").unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).unwrap();
        out.lines().next().unwrap().to_string()
    }

    // One test, because a new attempt anywhere ends the older ones.
    #[test]
    fn takes_only_its_own_answer_and_the_newest_attempt_wins() {
        let a = Attempt::start("en").unwrap();
        let url = Url::parse(&a.url("https://id.example/desktop/sign-in")).unwrap();
        assert!(!url.as_str().contains(&a.verifier));
        let (port, state, verifier) = (a.port(), a.state.clone(), a.verifier.clone());
        let waiting = std::thread::spawn(move || a.wait());
        assert!(browse(port, "/favicon.ico").contains("404"));
        assert!(browse(port, "/signed-in?code=stolen&state=wrong").contains("404"));
        assert!(browse(port, &format!("/signed-in?code=c1&state={state}")).contains("200"));
        let done = waiting.join().unwrap().unwrap();
        assert_eq!((done.code, done.verifier), ("c1".to_string(), verifier));

        let old = Attempt::start("en").unwrap();
        let new = Attempt::start("vi").unwrap();
        assert_eq!(old.wait().unwrap_err(), "replaced");
        let (port, state) = (new.port(), new.state.clone());
        let waiting = std::thread::spawn(move || new.wait());
        browse(port, &format!("/signed-in?error=cancelled&state={state}"));
        assert_eq!(waiting.join().unwrap().unwrap_err(), "cancelled");
    }
}
