#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[tauri::command]
async fn fetch_json(url: String) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .user_agent("TwitchChatMonitor/1.0")
        .build()
        .map_err(|e| e.to_string())?;

    let res = client
        .get(&url)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    res.text().await.map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![fetch_json])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
