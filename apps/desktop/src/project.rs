// Project files on this computer: <home>/Glot Studio/<project>/. The page gives project-relative
// paths; nothing outside that folder is read, written or removed, also not through a symbolic link.
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

const MAX_FILES: usize = 2_000;
const MAX_DEPTH: usize = 8;
const MAX_BYTES: u64 = 20 * 1024 * 1024;

#[derive(Debug, serde::Serialize)]
pub struct File {
    path: String,
    content: String,
}

#[derive(Debug, Default, serde::Serialize)]
pub struct Loaded {
    files: Vec<File>,
    /// Files left out because they are too large or not text; they stay as they are on disk.
    skipped: Vec<String>,
}

/// In the home folder, not Documents: macOS asks for permission there and may move it to iCloud.
pub fn base_dir() -> Option<PathBuf> {
    dirs::home_dir().map(|h| h.join("Glot Studio"))
}

/// One path segment that every system accepts: no separators, hidden names, or Windows devices.
fn valid_segment(s: &str) -> bool {
    let stem = s.split('.').next().unwrap_or_default().to_ascii_uppercase();
    let device = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4 && (stem.starts_with("COM") || stem.starts_with("LPT")));
    !s.is_empty()
        && s.len() <= 200
        && !s.starts_with('.')
        && !s.ends_with(['.', ' '])
        && !device
        && !s.chars().any(|c| c.is_control() || r#"/\<>:"|?*"#.contains(c))
}

pub struct Project {
    root: PathBuf,
}

impl Project {
    pub fn open(name: &str) -> Result<Self, String> {
        let base = base_dir().ok_or("no home folder")?;
        Self::open_in(&base, name)
    }

    fn open_in(base: &Path, name: &str) -> Result<Self, String> {
        if !valid_segment(name) {
            return Err("invalid project name".into());
        }
        let dir = base.join(name);
        fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        let root = dir.canonicalize().map_err(|e| e.to_string())?;
        Ok(Self { root })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    fn resolve(&self, path: &str) -> Result<PathBuf, String> {
        let parts: Vec<&str> = path.split('/').collect();
        if parts.len() > MAX_DEPTH || !parts.iter().all(|p| valid_segment(p)) {
            return Err(format!("{path}: this name cannot be used for a file on this computer"));
        }
        let full = parts.iter().fold(self.root.clone(), |dir, p| dir.join(p));
        // The nearest folder that exists must really be inside the project (no link leads out).
        let real = full.ancestors().skip(1).find_map(|a| a.canonicalize().ok());
        let link = fs::symlink_metadata(&full).is_ok_and(|m| m.is_symlink());
        if link || !real.is_some_and(|r| r.starts_with(&self.root)) {
            return Err(format!("{path}: outside the project folder"));
        }
        Ok(full)
    }

    pub fn load(&self) -> io::Result<Loaded> {
        let mut out = Loaded::default();
        self.walk(&self.root, "", 1, &mut out)?;
        out.files.sort_by(|a, b| a.path.cmp(&b.path));
        Ok(out)
    }

    fn walk(&self, dir: &Path, prefix: &str, depth: usize, out: &mut Loaded) -> io::Result<()> {
        for entry in fs::read_dir(dir)? {
            let entry = entry?;
            let Ok(name) = entry.file_name().into_string() else { continue };
            // Hidden files (.git, .DS_Store) and links are not part of the project.
            if !valid_segment(&name) || name == "node_modules" {
                continue;
            }
            let path = format!("{prefix}{name}");
            let meta = entry.metadata()?;
            if meta.is_dir() && depth < MAX_DEPTH {
                self.walk(&entry.path(), &format!("{path}/"), depth + 1, out)?;
            } else if meta.is_file() {
                let text = (meta.len() <= MAX_BYTES && out.files.len() < MAX_FILES)
                    .then(|| fs::read(entry.path()).ok())
                    .flatten()
                    .and_then(|b| String::from_utf8(b).ok())
                    .filter(|t| !t.contains('\0'));
                match text {
                    Some(content) => out.files.push(File { path, content }),
                    None => out.skipped.push(path),
                }
            }
        }
        Ok(())
    }

    /// Writes beside the file and renames, so a crash never leaves half a file.
    pub fn write(&self, path: &str, content: &str) -> Result<(), String> {
        let full = self.resolve(path)?;
        let dir = full.parent().ok_or("invalid path")?;
        let name = full.file_name().unwrap_or_default().to_string_lossy();
        let temp = dir.join(format!(".{name}.saving"));
        fs::create_dir_all(dir)
            .and_then(|()| fs::write(&temp, content))
            .and_then(|()| fs::rename(&temp, &full))
            .map_err(|e| {
                let _ = fs::remove_file(&temp);
                format!("{path}: {e}")
            })
    }

    pub fn remove(&self, path: &str) -> Result<(), String> {
        match fs::remove_file(self.resolve(path)?) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(format!("{path}: {e}")),
            _ => Ok(()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn project() -> (tempfile::TempDir, Project) {
        let dir = tempfile::tempdir().unwrap();
        let p = Project::open_in(dir.path(), "default").unwrap();
        (dir, p)
    }

    #[test]
    fn keeps_files_and_skips_what_is_not_text() {
        let (_dir, p) = project();
        p.write("src/ema cross.glot", "// chữ\n").unwrap();
        p.write("src/ema cross.glot", "// new\n").unwrap();
        fs::write(p.root().join("model.bin"), [0, 159, 146]).unwrap();
        fs::create_dir(p.root().join(".git")).unwrap();
        fs::write(p.root().join(".git/config"), "x").unwrap();
        let got = p.load().unwrap();
        assert_eq!(got.files.len(), 1);
        assert_eq!((got.files[0].path.as_str(), got.files[0].content.as_str()), ("src/ema cross.glot", "// new\n"));
        assert_eq!(got.skipped, ["model.bin"]);
        p.remove("src/ema cross.glot").unwrap();
        p.remove("src/ema cross.glot").unwrap(); // already gone is fine
        assert!(p.load().unwrap().files.is_empty());
    }

    #[test]
    fn refuses_paths_that_leave_the_project() {
        let (dir, p) = project();
        for bad in ["../x", "a/../../x", "/etc/x", "a//b", "C:/x", "a\\..\\x", ".git/config", "nul.txt", "x:y", "", "a."] {
            assert!(p.write(bad, "x").is_err(), "{bad}");
            assert!(p.remove(bad).is_err(), "{bad}");
        }
        for bad in ["..", "a/b", "", ".hidden"] {
            assert!(Project::open_in(dir.path(), bad).is_err(), "{bad}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn does_not_follow_links_out() {
        let (dir, p) = project();
        let outside = dir.path().join("outside");
        fs::create_dir(&outside).unwrap();
        fs::write(outside.join("secret.txt"), "s").unwrap();
        std::os::unix::fs::symlink(&outside, p.root().join("link")).unwrap();
        std::os::unix::fs::symlink(outside.join("secret.txt"), p.root().join("file.txt")).unwrap();
        assert!(p.write("link/new.txt", "x").is_err());
        assert!(p.write("link/deeper/new.txt", "x").is_err());
        assert!(p.write("file.txt", "x").is_err());
        assert!(p.remove("link/secret.txt").is_err());
        assert!(p.load().unwrap().files.is_empty());
    }
}
