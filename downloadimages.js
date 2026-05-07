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