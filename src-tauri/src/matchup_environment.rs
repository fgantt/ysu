use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchupInspection {
    pub side: u8,
    pub engine_id: String,
    pub paths: HashMap<String, String>,
}

#[derive(Serialize)]
pub struct InspectedFile {
    pub option: String,
    pub path: String,
    pub status: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectedEngine {
    pub id: String,
    pub side: u8,
    pub executable_stamp: Option<String>,
    pub files: Vec<InspectedFile>,
}

pub fn inspect_engine(request: MatchupInspection, executable: &str) -> InspectedEngine {
    let executable_path = Path::new(executable);
    let stamp = std::fs::metadata(executable_path)
        .ok()
        .map(|metadata| format!("{}:{:?}", metadata.len(), metadata.modified().ok()));
    let files = request
        .paths
        .into_iter()
        .filter(|(name, value)| {
            ["evalfile", "evaldir"].contains(&name.to_ascii_lowercase().as_str())
                && !value.is_empty()
                && value != "<empty>"
        })
        .map(|(option, value)| {
            let path = evaluation_path(executable_path, &value);
            let status = match std::fs::metadata(&path) {
                Ok(metadata) if metadata.is_file() => "file",
                Ok(metadata) if metadata.is_dir() => "directory",
                Ok(_) => "unknown",
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => "missing",
                Err(_) => "unknown",
            };
            InspectedFile {
                option,
                path: path.to_string_lossy().into_owned(),
                status,
            }
        })
        .collect();
    InspectedEngine {
        id: request.engine_id,
        side: request.side,
        executable_stamp: stamp,
        files,
    }
}

fn evaluation_path(executable: &Path, value: &str) -> PathBuf {
    let path = Path::new(value);
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        executable.parent().unwrap_or(Path::new(".")).join(path)
    }
}

pub fn physical_memory_mib() -> Option<u64> {
    #[cfg(target_os = "macos")]
    {
        let output = std::process::Command::new("/usr/sbin/sysctl")
            .args(["-n", "hw.memsize"])
            .output()
            .ok()?;
        if !output.status.success() {
            return None;
        }
        return String::from_utf8(output.stdout)
            .ok()?
            .trim()
            .parse::<u64>()
            .ok()
            .map(|bytes| bytes / 1024 / 1024);
    }
    #[cfg(target_os = "linux")]
    {
        let raw = std::fs::read_to_string("/proc/meminfo").ok()?;
        return raw.lines().find_map(|line| {
            line.strip_prefix("MemTotal:")
                .and_then(|value| value.split_whitespace().next())
                .and_then(|value| value.parse::<u64>().ok())
                .map(|kib| kib / 1024)
        });
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn resolves_evaluation_paths_from_engine_working_directory() {
        assert_eq!(
            evaluation_path(Path::new("/engines/fairy/engine"), "weights.nnue"),
            PathBuf::from("/engines/fairy/weights.nnue")
        );
        assert_eq!(
            evaluation_path(Path::new("/engines/fairy/engine"), "/data/weights.nnue"),
            PathBuf::from("/data/weights.nnue")
        );
    }
    #[test]
    fn distinguishes_files_directories_and_missing_paths_without_executing_anything() {
        let directory = std::env::temp_dir().join(format!("ysu-matchup-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&directory).unwrap();
        let executable = directory.join("engine");
        std::fs::write(&executable, b"not executable").unwrap();
        let request = MatchupInspection {
            side: 1,
            engine_id: "config".into(),
            paths: HashMap::from([
                ("EvalFile".into(), "missing.nnue".into()),
                ("EvalDir".into(), ".".into()),
                ("OtherFile".into(), "ignored".into()),
            ]),
        };
        let result = inspect_engine(request, executable.to_str().unwrap());
        assert!(result.executable_stamp.is_some());
        assert_eq!(result.files.len(), 2);
        assert!(result
            .files
            .iter()
            .any(|file| file.option == "EvalFile" && file.status == "missing"));
        assert!(result
            .files
            .iter()
            .any(|file| file.option == "EvalDir" && file.status == "directory"));
        let request = MatchupInspection {
            side: 0,
            engine_id: "config".into(),
            paths: HashMap::from([("EvalFile".into(), "engine".into())]),
        };
        assert_eq!(
            inspect_engine(request, executable.to_str().unwrap()).files[0].status,
            "file"
        );
        std::fs::remove_dir_all(directory).unwrap();
    }
}
