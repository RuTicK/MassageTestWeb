(() => {
  const KEY = 'salasuk-chat';
  const GREETING = 'สวัสดีค่ะ น้องสุขจากร้านศาลาสุขยินดีให้บริการค่ะ 🌸\nสอบถามเรื่องบริการ ราคา เวลาเปิด หรือเช็กคิวว่างได้เลยนะคะ';
  const CHIPS = ['มีบริการอะไรบ้าง', 'ราคาเท่าไหร่', 'พรุ่งนี้มีคิวว่างไหม', 'ร้านอยู่ที่ไหน'];
  let history = [];
  try { history = JSON.parse(sessionStorage.getItem(KEY)) || []; } catch {}
  let busy = false;

  document.body.insertAdjacentHTML('beforeend', `
    <div class="chat-tip" id="chatTip">มีคำถาม? แชทกับเราได้เลยค่ะ</div>
    <button class="chat-fab" id="chatFab" aria-label="เปิดแชท">💬<span class="dot"></span></button>
    <section class="chat-box" id="chatBox" aria-label="แชทสอบถาม">
      <header class="chat-head">
        <div class="chat-avatar">❀</div>
        <div><b>น้องสุข · ศาลาสุข</b><small>ผู้ช่วย AI พร้อมตอบ</small></div>
        <button class="chat-close" id="chatClose" aria-label="ปิดแชท">×</button>
      </header>
      <div class="chat-msgs" id="chatMsgs"></div>
      <div class="chat-chips" id="chatChips">${CHIPS.map((c) => `<button type="button">${c}</button>`).join('')}</div>
      <form class="chat-form" id="chatForm">
        <input id="chatInput" placeholder="พิมพ์ข้อความ..." maxlength="500" autocomplete="off">
        <button aria-label="ส่ง">➤</button>
      </form>
      <div class="chat-note">ตอบโดย AI อาจคลาดเคลื่อนได้ · ยืนยันกับร้านอีกครั้ง</div>
    </section>`);

  const msgs = document.getElementById('chatMsgs');
  const input = document.getElementById('chatInput');
  const add = (role, text) => {
    const d = document.createElement('div');
    d.className = 'msg ' + role;
    d.textContent = text;
    msgs.appendChild(d);
    msgs.scrollTop = msgs.scrollHeight;
    return d;
  };
  const render = () => {
    msgs.innerHTML = '';
    add('bot', GREETING);
    history.forEach((m) => add(m.role === 'user' ? 'user' : 'bot', m.content));
    document.getElementById('chatChips').hidden = history.length > 0;
  };
  render();

  const open = (v) => {
    document.body.classList.toggle('chat-open', v);
    document.querySelector('#chatFab .dot')?.remove();
    if (v) setTimeout(() => input.focus(), 300);
  };
  document.getElementById('chatFab').onclick = () => open(true);
  document.getElementById('chatClose').onclick = () => open(false);
  document.getElementById('chatTip').onclick = () => open(true);
  setTimeout(() => document.getElementById('chatTip')?.classList.add('gone'), 12000);

  async function send(text) {
    text = text.trim();
    if (!text || busy) return;
    busy = true;
    document.getElementById('chatChips').hidden = true;
    history.push({ role: 'user', content: text });
    add('user', text);
    input.value = '';
    const typing = document.createElement('div');
    typing.className = 'msg bot typing';
    typing.innerHTML = '<i></i><i></i><i></i>';
    msgs.appendChild(typing);
    msgs.scrollTop = msgs.scrollHeight;
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: history.slice(-12) }) });
      const data = await r.json();
      typing.remove();
      if (!r.ok) throw new Error(data.error);
      history.push({ role: 'assistant', content: data.reply });
      add('bot', data.reply);
      sessionStorage.setItem(KEY, JSON.stringify(history.slice(-20)));
    } catch (e) {
      typing.remove();
      history.pop();
      add('bot err', e.message || 'ส่งข้อความไม่สำเร็จ กรุณาลองใหม่ค่ะ');
    } finally { busy = false; }
  }
  document.getElementById('chatForm').onsubmit = (e) => { e.preventDefault(); send(input.value); };
  document.getElementById('chatChips').onclick = (e) => e.target.matches('button') && (open(true), send(e.target.textContent));
})();
