# ChatGPT Image Downloader

A browser console script that scans all your ChatGPT conversations and downloads every image you uploaded, organized into folders — one per chat.

---

## Requirements

- Google Chrome or Microsoft Edge (the File System Access API is not supported on Firefox or Safari)
- A logged-in ChatGPT account at https://chatgpt.com

---

## Step-by-Step Guide

### Step 1 — Open ChatGPT

Go to https://chatgpt.com and make sure you are logged in to your account.

![alt text](screenshots/image.png)
---

### Step 2 — Open the Browser Console

Press F12 on your keyboard (or Cmd + Option + I on Mac) to open the Developer Tools panel.

Then click the Console tab at the top of the panel.

![alt text](screenshots/image-1.png)
---

### Step 3 — Allow Pasting (Chrome Security Step)

Chrome may block pasting for security. If you see a warning, type the following exactly into the console and press Enter:

```
allow pasting
```

![alt text](screenshots/image-2.png)
---

### Step 4 — Paste the Script

Copy the full script below and paste it into the console, then press Enter.

```javascript
async function downloadAllUploadedImages() {
  const delay = ms => new Promise(res => setTimeout(res, ms));

  console.log("Please select or create a folder to save images into...");
  let dirHandle;
  try {
    dirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
    console.log("Folder selected: " + dirHandle.name);
  } catch(e) {
    console.error("No folder selected. Aborting.");
    return;
  }

  console.log("Fetching session token...");
  let accessToken = null;
  try {
    const sessionRes = await fetch("/api/auth/session");
    const sessionData = await sessionRes.json();
    accessToken = sessionData?.accessToken;
    if (accessToken) console.log("Token found");
  } catch(e) {}

  if (!accessToken) {
    try {
      const r = await fetch("/backend-api/accounts/check/v4-2023-04-27", { credentials: "include" });
      const d = await r.json();
      accessToken = d?.jwt;
      if (accessToken) console.log("Token found via fallback");
    } catch(e) {}
  }

  const headers = {
    "Content-Type": "application/json",
    ...(accessToken ? { "Authorization": `Bearer ${accessToken}` } : {})
  };

  let offset = 0;
  const limit = 50;
  let totalDownloaded = 0;
  let chatCount = 0;
  let totalChats = null;

  console.log("Starting scan of ALL conversations...");

  while (true) {
    let convData;
    try {
      const convRes = await fetch(`/backend-api/conversations?offset=${offset}&limit=${limit}&order=updated`, {
        credentials: "include",
        headers
      });
      convData = await convRes.json();
    } catch(e) {
      console.error("Failed to fetch conversation list:", e.message);
      break;
    }

    const conversations = convData.items || [];

    if (totalChats === null) {
      totalChats = convData.total || 0;
      console.log("Total conversations to scan: " + totalChats);
      if (totalChats === 0) {
        console.log("ChatGPT reports 0 conversations. Are you logged into the right account?");
        break;
      }
    }

    if (conversations.length === 0) { break; }

    console.log("Batch: chats " + (offset + 1) + " to " + (offset + conversations.length) + " of " + totalChats);

    for (const conv of conversations) {
      chatCount++;
      const safeTitle = (conv.title || "untitled").replace(/[^a-z0-9]/gi, "_").slice(0, 40);
      console.log("[" + chatCount + "/" + totalChats + "] " + (conv.title || "Untitled"));

      let chatFolder;
      try {
        chatFolder = await dirHandle.getDirectoryHandle(`${String(chatCount).padStart(4,"0")}_${safeTitle}`, { create: true });
        console.log("  Subfolder created: " + chatFolder.name);
      } catch(e) {
        console.warn("  Could not create subfolder, saving to root folder.");
        chatFolder = dirHandle;
      }

      let msgData;
      try {
        const msgRes = await fetch(`/backend-api/conversation/${conv.id}`, {
          credentials: "include",
          headers
        });
        msgData = await msgRes.json();
      } catch(e) {
        console.warn("  Could not load chat, skipping.");
        continue;
      }

      const mapping = msgData.mapping || {};
      let imagesInChat = 0;

      for (const node of Object.values(mapping)) {
        const role = node?.message?.author?.role;
        if (role !== "user") continue;

        const parts = node?.message?.content?.parts || [];

        for (const part of parts) {
          if (part?.content_type === "image_asset_pointer" && part?.asset_pointer) {
            const fileId = part.asset_pointer.replace("file-service://", "");

            try {
              const dlRes = await fetch(`/backend-api/files/${fileId}/download`, {
                credentials: "include",
                headers
              });
              const dlData = await dlRes.json();
              const imageUrl = dlData.download_url;

              if (imageUrl) {
                const imgRes = await fetch(imageUrl);
                const blob = await imgRes.blob();

                const ext = blob.type.includes("png") ? "png"
                          : blob.type.includes("jpeg") ? "jpg"
                          : blob.type.includes("webp") ? "webp"
                          : blob.type.includes("gif") ? "gif"
                          : "png";

                const fileName = `img_${String(imagesInChat + 1).padStart(3,"0")}__${fileId}.${ext}`;
                const fileHandle = await chatFolder.getFileHandle(fileName, { create: true });
                const writable = await fileHandle.createWritable();
                await writable.write(blob);
                await writable.close();

                imagesInChat++;
                totalDownloaded++;
                console.log("  [Total: " + totalDownloaded + "] Saved: " + chatFolder.name + "/" + fileName);
                await delay(500);
              }
            } catch(e) {
              console.warn("  Failed: " + fileId + ": " + e.message);
            }
          }
        }
      }

      if (imagesInChat === 0) console.log("  No images in this chat.");
      else console.log("  " + imagesInChat + " image(s) saved in subfolder.");

      await delay(300);
    }

    offset += limit;
    if (offset >= totalChats) {
      console.log("Reached end of all conversations.");
      break;
    }

    await delay(600);
  }

  console.log("ALL DONE!");
  console.log("Chats scanned: " + chatCount + " / " + totalChats);
  console.log("Total images downloaded: " + totalDownloaded);
}

downloadAllUploadedImages();
```



---

### Step 5 — Choose or Create a Folder

A folder picker dialog will appear. You can:
- Select an existing folder, or
- Click New Folder to create one (for example, name it "ChatGPT_Images")

Then click Select Folder.


---

### Step 6 — Watch It Run

The script will start scanning all your conversations and saving images. You will see live progress in the console like this:

```
Starting scan of ALL conversations...
Total conversations to scan: 312
Batch: chats 1 to 50 of 312

[1/312] My design project
  Subfolder created: 0001_My_design_project
  [Total: 1] Saved: 0001_My_design_project/img_001__file-abc123.png
  1 image(s) saved in subfolder.

[2/312] Logo ideas
  No images in this chat.

[3/312] Photo edit request
  Subfolder created: 0003_Photo_edit_request
  [Total: 2] Saved: 0003_Photo_edit_request/img_001__file-xyz456.jpg
  [Total: 3] Saved: 0003_Photo_edit_request/img_002__file-def789.png
  2 image(s) saved in subfolder.
```



---

### Step 7 — Done

When finished, the console will show a final summary:

```
ALL DONE!
Chats scanned: 312 / 312
Total images downloaded: 47
```

---

### Step 8 — Check Your Folder

Open the folder you selected. You will find one subfolder per chat that contained images, named with a number and the chat title.

```
ChatGPT_Images/
  0001_My_design_project/
      img_001__file-abc123.png
  0003_Photo_edit_request/
      img_001__file-xyz456.jpg
      img_002__file-def789.png
  0007_Brand_mood_board/
      img_001__file-ghi000.webp
```

>

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Total conversations: 0 | Make sure you are logged in to the correct ChatGPT account |
| Folder picker does not appear | Make sure you are using Chrome or Edge, not Firefox or Safari |
| Some images fail to download | They may have expired on ChatGPT's servers — this is normal |
| Script stops mid-way | Paste and run it again — subfolders already created will not be duplicated |
| Chrome blocks pasting | Type "allow pasting" in the console first, then paste the script |

---

## Notes

- Only images you uploaded are downloaded — not images generated by ChatGPT
- Works on Chrome and Edge only
- Your session token is never stored or transmitted anywhere — it is used locally in your browser only
- The script adds a small delay between requests to avoid being rate-limited by ChatGPT