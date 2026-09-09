chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "parseHTML") {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(msg.html, "text/html");

      const numberText = doc.querySelector(".section span")?.innerText || "0";
      const match = numberText.match(/\d+/);
      const number = match ? match[0] : "0";

      sendResponse({ value: number });
    } catch (err) {
      console.error("Offscreen parse error:", err);
      sendResponse({ value: "0" });
    }
  }
  return true;
});
