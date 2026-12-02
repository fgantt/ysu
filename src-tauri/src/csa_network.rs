use serde::{Deserialize, Serialize};
use std::{collections::HashMap, sync::Arc, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    net::TcpStream,
    sync::{mpsc, watch, Mutex},
    time::timeout,
};

const MAX_LINE: usize = 8192;
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CsaConnect {
    pub connection_id: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub password: String,
}
#[derive(Clone, Debug, Serialize)]
pub struct CsaEvent {
    pub kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}
impl CsaEvent {
    fn status(kind: &'static str, message: Option<String>) -> Self {
        Self {
            kind,
            line: None,
            message,
        }
    }
}
struct Session {
    send: mpsc::Sender<String>,
    cancel: watch::Sender<bool>,
    token: String,
}
#[derive(Default, Clone)]
pub struct CsaNetwork {
    sessions: Arc<Mutex<HashMap<String, Session>>>,
}
fn validate_connect(request: &CsaConnect) -> Result<(), String> {
    if request.connection_id.is_empty()
        || request.connection_id.len() > 128
        || !request
            .connection_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        || request.host.is_empty()
        || request.host.len() > 253
        || request
            .host
            .bytes()
            .any(|b| b.is_ascii_whitespace() || b == b'/' || b == b'\\')
        || request.port == 0
        || request.username.is_empty()
        || request.username.len() > 32
        || !request
            .username
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        || request.password.is_empty()
        || request.password.len() > 32
        || !request.password.bytes().all(|b| (0x21..=0x7e).contains(&b))
    {
        return Err("Invalid CSA address or login. Use a host, port 1–65535, ASCII username (letters/digits/_/-), and 1–32 non-space ASCII password bytes.".into());
    }
    Ok(())
}
fn valid_command(line: &str) -> bool {
    if line.len() > 512 || line.bytes().any(|b| !(0x20..=0x7e).contains(&b)) {
        return false;
    }
    if ["LOGOUT", "%TORYO", "%KACHI", "AGREE", "REJECT"].contains(&line) {
        return true;
    }
    if let Some(id) = line
        .strip_prefix("AGREE ")
        .or_else(|| line.strip_prefix("REJECT "))
    {
        return !id.is_empty() && id.len() <= 256 && !id.contains(' ');
    }
    let bytes = line.as_bytes();
    bytes.len() == 7
        && [b'+', b'-'].contains(&bytes[0])
        && bytes[1..5].iter().all(u8::is_ascii_digit)
        && bytes[5..7].iter().all(u8::is_ascii_uppercase)
}
async fn read_line<R: tokio::io::AsyncRead + Unpin>(
    reader: &mut BufReader<R>,
    line: &mut Vec<u8>,
) -> Result<Option<String>, String> {
    loop {
        let available = reader
            .fill_buf()
            .await
            .map_err(|_| "CSA socket read failed")?;
        if available.is_empty() {
            return if line.is_empty() {
                Ok(None)
            } else {
                Err("CSA server closed an incomplete line".into())
            };
        }
        let count = available
            .iter()
            .position(|byte| *byte == b'\n')
            .map_or(available.len(), |index| index + 1);
        if line.len() + count > MAX_LINE + 2 {
            return Err("CSA server exceeded the line limit".into());
        }
        let complete = available[count - 1] == b'\n';
        line.extend_from_slice(&available[..count]);
        reader.consume(count);
        if complete {
            line.pop();
            if line.last() == Some(&b'\r') {
                line.pop();
            }
            if line.len() > MAX_LINE || line.iter().any(|byte| !(0x20..=0x7f).contains(byte)) {
                return Err("CSA server sent an invalid protocol line".into());
            }
            return String::from_utf8(std::mem::take(line))
                .map(Some)
                .map_err(|_| "CSA server sent non-ASCII text".into());
        }
    }
}
impl CsaNetwork {
    pub async fn connect(
        &self,
        request: CsaConnect,
        emit: Arc<dyn Fn(CsaEvent) + Send + Sync>,
    ) -> Result<(), String> {
        validate_connect(&request)?;
        let (send, mut commands) = mpsc::channel::<String>(32);
        let (cancel, mut cancelled) = watch::channel(false);
        let id = request.connection_id.clone();
        let token = uuid::Uuid::new_v4().to_string();
        {
            let mut sessions = self.sessions.lock().await;
            if sessions.contains_key(&id) {
                return Err("CSA connection already exists".into());
            }
            if sessions.len() >= 4 {
                return Err("Too many CSA connections".into());
            }
            sessions.insert(
                id.clone(),
                Session {
                    send,
                    cancel,
                    token: token.clone(),
                },
            );
        }
        let sessions = self.sessions.clone();
        tokio::spawn(async move {
            let run = async {
                let stream = tokio::select! {
                    _ = cancelled.changed() => return Ok(()),
                    connected = timeout(Duration::from_secs(10), TcpStream::connect((request.host.as_str(), request.port))) => {
                        connected.map_err(|_| "CSA connection timed out".to_string())?.map_err(|_| "Could not connect to the CSA server".to_string())?
                    }
                };
                stream.set_nodelay(true).map_err(|_| "Could not configure CSA connection")?;
                let (read, mut write) = stream.into_split();
                // Credentials are sent only here. Never emit or log this command or the request.
                let login = format!("LOGIN {} {}\n", request.username, request.password);
                timeout(Duration::from_secs(3), write.write_all(login.as_bytes())).await
                    .map_err(|_| "CSA login write timed out")?.map_err(|_| "CSA login write failed")?;
                drop(login); drop(request.password);
                emit(CsaEvent::status("connected", None));
                let mut reader = BufReader::new(read);
                let mut pending_line = Vec::new();
                loop {
                    tokio::select! {
                        _ = cancelled.changed() => break,
                        command = commands.recv() => {
                            let Some(command) = command else { break; };
                            timeout(Duration::from_secs(3), write.write_all(format!("{}\n", command).as_bytes())).await
                                .map_err(|_| "CSA command write timed out")?.map_err(|_| "CSA command write failed")?;
                        }
                        line = read_line(&mut reader, &mut pending_line) => {
                            let Some(line) = line? else { break; };
                            // LOGIN is a client-only command; do not relay credential echoes from a nonconforming server.
                            if line.starts_with("LOGIN ") { return Err("CSA server echoed a private login command".into()); }
                            emit(CsaEvent { kind: "line", line: Some(line), message: None });
                        }
                    }
                }
                let _ = write.shutdown().await;
                Ok::<(), String>(())
            }.await;
            {
                let mut sessions = sessions.lock().await;
                if sessions
                    .get(&id)
                    .is_some_and(|session| session.token == token)
                {
                    sessions.remove(&id);
                }
            }
            if let Err(message) = run {
                emit(CsaEvent::status("error", Some(message)));
            }
            emit(CsaEvent::status("disconnected", None));
        });
        Ok(())
    }
    pub async fn send(&self, id: &str, line: String) -> Result<(), String> {
        if !valid_command(&line) {
            return Err("Unsupported CSA command or invalid line framing".into());
        }
        let sender = self
            .sessions
            .lock()
            .await
            .get(id)
            .map(|session| session.send.clone())
            .ok_or("CSA connection is closed")?;
        timeout(Duration::from_secs(3), sender.send(line))
            .await
            .map_err(|_| "CSA send queue timed out")?
            .map_err(|_| "CSA connection is closed".into())
    }
    pub async fn disconnect(&self, id: &str) {
        if let Some(session) = self.sessions.lock().await.remove(id) {
            let _ = session.cancel.send(true);
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use tokio::net::TcpListener;
    #[test]
    fn rejects_injection_and_non_protocol_commands() {
        for command in [
            "LOGIN user secret",
            "AGREE game\n%TORYO",
            "+7776FU,T1",
            "%%%",
            "LOGOUT\r",
        ] {
            assert!(!valid_command(command));
        }
        for command in [
            "AGREE game",
            "REJECT game",
            "%TORYO",
            "%KACHI",
            "+7776FU",
            "LOGOUT",
        ] {
            assert!(valid_command(command));
        }
        let request = CsaConnect {
            connection_id: "test".into(),
            host: "localhost".into(),
            port: 4081,
            username: "name\nquit".into(),
            password: "test".into(),
        };
        assert!(validate_connect(&request).is_err());
    }
    #[tokio::test]
    async fn frames_fragmented_lines_and_bounds_untrusted_input() {
        let (mut writer, read) = tokio::io::duplex(20000);
        writer
            .write_all(b"START:game\r\n+7776FU,T1\n")
            .await
            .unwrap();
        let mut reader = BufReader::new(read);
        let mut pending = Vec::new();
        assert_eq!(
            read_line(&mut reader, &mut pending)
                .await
                .unwrap()
                .as_deref(),
            Some("START:game")
        );
        assert_eq!(
            read_line(&mut reader, &mut pending)
                .await
                .unwrap()
                .as_deref(),
            Some("+7776FU,T1")
        );
        writer.write_all(&vec![b'x'; MAX_LINE + 3]).await.unwrap();
        assert!(read_line(&mut reader, &mut pending)
            .await
            .unwrap_err()
            .contains("line limit"));
    }
    #[tokio::test]
    async fn retains_partial_framing_when_command_selection_cancels_a_read() {
        let (mut writer, read) = tokio::io::duplex(100);
        let mut reader = BufReader::new(read);
        let mut pending = Vec::new();
        writer.write_all(b"BEGIN Game_").await.unwrap();
        assert!(timeout(
            Duration::from_millis(1),
            read_line(&mut reader, &mut pending)
        )
        .await
        .is_err());
        writer.write_all(b"Summary\n").await.unwrap();
        assert_eq!(
            read_line(&mut reader, &mut pending)
                .await
                .unwrap()
                .as_deref(),
            Some("BEGIN Game_Summary")
        );
    }
    #[tokio::test]
    async fn connects_logs_in_sends_moves_and_disconnects_owned_socket() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = tokio::spawn(async move {
            let (socket, _) = listener.accept().await.unwrap();
            let (read, mut write) = socket.into_split();
            let mut read = BufReader::new(read);
            let mut pending = Vec::new();
            assert_eq!(
                read_line(&mut read, &mut pending).await.unwrap().as_deref(),
                Some("LOGIN user fixture-secret")
            );
            write
                .write_all(b"LOGIN:user OK\nBEGIN Game_Sum")
                .await
                .unwrap();
            write.write_all(b"mary\nEND Game_Summary\n").await.unwrap();
            assert_eq!(
                read_line(&mut read, &mut pending).await.unwrap().as_deref(),
                Some("AGREE game")
            );
            write.write_all(b"START:game\n").await.unwrap();
            assert_eq!(read_line(&mut read, &mut pending).await.unwrap(), None);
        });
        let manager = CsaNetwork::default();
        let (events, mut received) = mpsc::unbounded_channel();
        manager
            .connect(
                CsaConnect {
                    connection_id: "test".into(),
                    host: "127.0.0.1".into(),
                    port,
                    username: "user".into(),
                    password: "fixture-secret".into(),
                },
                Arc::new(move |event| {
                    let _ = events.send(event);
                }),
            )
            .await
            .unwrap();
        assert_eq!(received.recv().await.unwrap().kind, "connected");
        assert_eq!(
            received.recv().await.unwrap().line.as_deref(),
            Some("LOGIN:user OK")
        );
        assert_eq!(
            received.recv().await.unwrap().line.as_deref(),
            Some("BEGIN Game_Summary")
        );
        assert_eq!(
            received.recv().await.unwrap().line.as_deref(),
            Some("END Game_Summary")
        );
        manager.send("test", "AGREE game".into()).await.unwrap();
        assert_eq!(
            received.recv().await.unwrap().line.as_deref(),
            Some("START:game")
        );
        manager.disconnect("test").await;
        timeout(Duration::from_secs(2), server)
            .await
            .unwrap()
            .unwrap();
        assert!(manager.send("test", "%TORYO".into()).await.is_err());
    }
}
