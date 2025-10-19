const SIGNALING_URL = "http://localhost:3000"; // change to Railway URL after deploy
const socket = io(SIGNALING_URL);

const findBtn = document.getElementById("findBtn");
const nextBtn = document.getElementById("nextBtn");
const toggleVideo = document.getElementById("toggleVideo");
const videoArea = document.getElementById("videoArea");
const localVideo = document.getElementById("localVideo");
const remoteVideo = document.getElementById("remoteVideo");
const messages = document.getElementById("messages");
const msgInput = document.getElementById("msgInput");
const sendBtn = document.getElementById("sendBtn");

let partnerId = null;
let rtc = null;
let dataChannel = null;
let useVideo = false;
let localStream = null;

findBtn.onclick = () => {
  socket.emit("findPartner");
  findBtn.disabled = true;
};
nextBtn.onclick = () => {
  socket.emit("next");
  nextBtn.disabled = true;
  teardown();
};
toggleVideo.onclick = async () => {
  useVideo = !useVideo;
  toggleVideo.textContent = "Video: " + (useVideo ? "On" : "Off");
  videoArea.classList.toggle("hidden", !useVideo);
  if (useVideo && !localStream) {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    localVideo.srcObject = localStream;
  }
};
sendBtn.onclick = sendMessage;
msgInput.onkeypress = (e) => { if (e.key === "Enter") sendMessage(); };

function sendMessage() {
  const text = msgInput.value.trim();
  if (!text) return;
  addMsg(text, "me");
  msgInput.value = "";
  if (dataChannel?.readyState === "open") {
    dataChannel.send(JSON.stringify({ type: "text", text }));
  }
}
function addMsg(text, who) {
  const div = document.createElement("div");
  div.className = "msg " + who;
  div.textContent = text;
  messages.appendChild(div);
  messages.scrollTop = messages.scrollHeight;
}

socket.on("matched", async ({ partnerId: pid }) => {
  partnerId = pid;
  nextBtn.disabled = false;
  await startRTC(true);
});
socket.on("partnerLeft", () => {
  addMsg("Partner left", "them");
  partnerId = null;
  nextBtn.disabled = true;
  findBtn.disabled = false;
  teardown();
});
socket.on("signal", async ({ from, data }) => {
  if (from !== partnerId) return;
  if (!rtc) await startRTC(false);
  if (data.type === "offer") {
    await rtc.setRemoteDescription(data);
    const answer = await rtc.createAnswer();
    await rtc.setLocalDescription(answer);
    socket.emit("signal", { to: partnerId, data: rtc.localDescription });
  } else if (data.type === "answer") {
    await rtc.setRemoteDescription(data);
  } else if (data.candidate) {
    await rtc.addIceCandidate(data);
  }
});

async function startRTC(isCaller) {
  rtc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
  if (isCaller) {
    dataChannel = rtc.createDataChannel("chat");
    bindDC();
  } else {
    rtc.ondatachannel = (e) => { dataChannel = e.channel; bindDC(); };
  }
  if (useVideo && localStream) {
    localStream.getTracks().forEach(t => rtc.addTrack(t, localStream));
  }
  rtc.ontrack = (e) => { remoteVideo.srcObject = e.streams[0]; };
  rtc.onicecandidate = (e) => {
    if (e.candidate) socket.emit("signal", { to: partnerId, data: e.candidate });
  };
  if (isCaller) {
    const offer = await rtc.createOffer();
    await rtc.setLocalDescription(offer);
    socket.emit("signal", { to: partnerId, data: rtc.localDescription });
  }
}
function bindDC() {
  dataChannel.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === "text") addMsg(msg.text, "them");
  };
}
function teardown() {
  if (dataChannel) dataChannel.close();
  if (rtc) rtc.close();
  rtc = null;
  dataChannel = null;
}
