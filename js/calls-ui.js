/* ============================================================
   calls-ui.js — voice calls between friends (WebRTC + PE3 signaling)
   ============================================================ */
(function (global) {
  'use strict';

  const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];
  let current = null;
  let pollTimer = null;
  let statusTimer = null;
  let polling = false;
  let audioEl = null;
  const seenCalls = new Set();

  function account() { return global.XMBAccount; }
  function xmb() { return global.XMB; }
  function warn(err) { console.warn('[PlayEmulator 3] call:', err && err.message ? err.message : err); }

  function attachRemote(event) {
    const stream = event.streams && event.streams[0];
    if (!stream) return;
    if (!audioEl) {
      audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      document.body.appendChild(audioEl);
    }
    audioEl.srcObject = stream;
    const play = audioEl.play();
    if (play && typeof play.catch === 'function') play.catch(() => {});
  }

  function waitForIce(pc) {
    return new Promise(resolve => {
      const done = () => { clearTimeout(timer); pc.onicecandidate = null; resolve(); };
      const timer = setTimeout(done, 5000);
      pc.onicecandidate = event => { if (!event.candidate) done(); };
    });
  }

  function makePeer(stream) {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    stream.getTracks().forEach(track => pc.addTrack(track, stream));
    pc.ontrack = attachRemote;
    return pc;
  }

  async function mic() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Микрофон недоступен. Откройте приложение через HTTPS или установленную версию PlayEmulator 3.');
    }
    return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  }

  function cleanup() {
    if (statusTimer) { clearInterval(statusTimer); statusTimer = null; }
    if (current) {
      try { if (current.pc) current.pc.close(); } catch (_) { /* noop */ }
      try { if (current.localStream) current.localStream.getTracks().forEach(t => t.stop()); } catch (_) { /* noop */ }
    }
    if (audioEl) {
      try { audioEl.pause(); audioEl.srcObject = null; } catch (_) { /* noop */ }
    }
    current = null;
  }

  function setCallText(text) {
    const el = document.getElementById('callState');
    if (el) el.textContent = text;
  }

  function showActive(peer, state) {
    if (!xmb()) return;
    xmb().openModal({
      title: 'Голосовой звонок', icon: 'message', narrow: true,
      render(body, foot) {
        body.innerHTML = '<div class="chat-friend"><span style="width:52px;height:52px;display:grid;place-items:center"></span>' +
          '<div><div class="cf-name"></div><div class="cf-status" id="callState"></div></div></div>' +
          '<p class="muted">Звонок идёт через защищённое соединение друзей.</p>';
        body.querySelector('.cf-name').textContent = (peer && peer.displayName) || 'Друг';
        setCallText(state);

        const mute = document.createElement('button');
        mute.className = 'ps-btn';
        mute.textContent = 'Выключить микрофон';
        mute.onclick = () => {
          if (!current || !current.localStream) return;
          const track = current.localStream.getAudioTracks()[0];
          if (!track) return;
          track.enabled = !track.enabled;
          mute.textContent = track.enabled ? 'Выключить микрофон' : 'Включить микрофон';
        };

        const hangup = document.createElement('button');
        hangup.className = 'ps-btn primary';
        hangup.textContent = 'Завершить звонок';
        hangup.onclick = () => hangUp();

        foot.append(mute, hangup);
      }
    });
  }

  function hangUp(status) {
    if (!current) return;
    const id = current.id;
    const peer = current.peer;
    cleanup();
    setCallText('Звонок завершён');
    if (account() && account().user) {
      account().callEnd(id, status).catch(warn);
    }
    if (xmb() && xmb().Audio) xmb().Audio.confirm();
    setTimeout(() => {
      if (xmb() && xmb().showToast) xmb().showToast('Звонок', 'Звонок с ' + ((peer && peer.displayName) || 'другом') + ' завершён', 'message');
    }, 50);
  }

  function trackStatus(id) {
    if (statusTimer) clearInterval(statusTimer);
    statusTimer = setInterval(async () => {
      if (!current || current.id !== id) { clearInterval(statusTimer); statusTimer = null; return; }
      try {
        const call = await account().callStatus(id);
        if (!current || current.id !== id) return;
        if ((call.status === 'ended' || call.status === 'declined') && current.role === 'caller') {
          const peer = current.peer;
          cleanup();
          setCallText(call.status === 'declined' ? 'Звонок отклонён' : 'Звонок завершён');
          if (xmb() && xmb().showToast) xmb().showToast('Звонок', 'Звонок с ' + ((peer && peer.displayName) || 'другом') + ' завершён', 'message');
          return;
        }
        if (call.status === 'active' && call.answer && current.role === 'caller' && !current.answered) {
          current.answered = true;
          await current.pc.setRemoteDescription({ type: 'answer', sdp: call.answer });
          current.status = 'active';
          setCallText('Звонок активен');
        }
      } catch (err) { warn(err); }
    }, 1500);
  }

  async function start(friend) {
    if (!account() || !account().user) throw new Error('Войдите в аккаунт, чтобы звонить друзьям.');
    if (current) throw new Error('Сейчас уже идёт звонок.');
    if (!friend || !friend.id) throw new Error('Звонки доступны только друзьям.');

    let stream = null;
    let pc = null;
    try {
      stream = await mic();
      pc = makePeer(stream);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitForIce(pc);
      const call = await account().callStart(friend.id, pc.localDescription.sdp);
      current = { id: call.id, peer: friend, role: 'caller', pc, localStream: stream, status: 'ringing', answered: false };
      showActive(friend, 'Исходящий вызов...');
      trackStatus(call.id);
      if (xmb() && xmb().Audio) xmb().Audio.confirm();
    } catch (err) {
      try { if (pc) pc.close(); } catch (_) { /* noop */ }
      try { if (stream) stream.getTracks().forEach(t => t.stop()); } catch (_) { /* noop */ }
      throw err;
    }
  }

  function showIncoming(item) {
    if (!xmb()) return;
    const peer = item.peer || {};
    xmb().openModal({
      title: 'Входящий звонок', icon: 'message', narrow: true,
      render(body, foot) {
        body.innerHTML = '<div class="chat-friend"><span style="width:52px;height:52px;display:grid;place-items:center"></span>' +
          '<div><div class="cf-name"></div><div class="cf-status">Голосовой звонок</div></div></div>';
        body.querySelector('.cf-name').textContent = peer.displayName || 'Друг';

        const accept = document.createElement('button');
        accept.className = 'ps-btn primary';
        accept.textContent = 'Ответить';
        accept.onclick = async () => {
          accept.disabled = true;
          let stream = null;
          let pc = null;
          try {
            stream = await mic();
            pc = makePeer(stream);
            await pc.setRemoteDescription({ type: 'offer', sdp: item.call.offer });
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await waitForIce(pc);
            await account().callAnswer(item.call.id, pc.localDescription.sdp);
            current = { id: item.call.id, peer, role: 'callee', pc, localStream: stream, status: 'active', answered: true };
            stream = null;
            pc = null;
            trackStatus(item.call.id);
            showActive(peer, 'Звонок активен');
          } catch (err) {
            try { if (pc) pc.close(); } catch (_) { /* noop */ }
            try { if (stream) stream.getTracks().forEach(t => t.stop()); } catch (_) { /* noop */ }
            warn(err);
            if (xmb() && xmb().showToast) xmb().showToast('Звонок', (err && err.message) || 'Не удалось ответить', 'message');
          }
        };

        const decline = document.createElement('button');
        decline.className = 'ps-btn';
        decline.textContent = 'Отклонить';
        decline.onclick = () => {
          seenCalls.add(item.call.id);
          if (account() && account().user) account().callEnd(item.call.id, 'declined').catch(warn);
          xmb().closeModal();
        };

        foot.append(accept, decline);
      }
    });
  }

  async function pollIncoming() {
    if (polling || !account() || !account().user || current) return;
    polling = true;
    try {
      const items = await account().callIncoming();
      (items || []).forEach(item => {
        if (!item || !item.call || seenCalls.has(item.call.id)) return;
        seenCalls.add(item.call.id);
        showIncoming(item);
      });
    } catch (err) { /* offline: next tick will retry */ }
    finally { polling = false; }
  }

  function start() {
    if (pollTimer) return;
    pollTimer = setInterval(pollIncoming, 2500);
  }

  function stop() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    cleanup();
  }

  global.XMBCalls = { start, stop, startCall: start, hangUp, get active() { return !!current; } };
})(window);
