const features = [
  ['拨动风铃', '拖动木顶让风铃摇摆；拉起任一吊管，松手听它自然碰撞。'],
  ['调一阵风', '滑动风力，从静止到阵风，风铃与枝叶一起随风摇动。'],
  ['五种音色', '暖铜、清银、琉璃、铝铃、水晶杯；切换时管身材质与光效随之变化。'],
  ['听见碰撞', '点击「开启声音」聆听碰撞音效，随时可关闭。初始为静音。'],
  ['推门与环绕', '左右拖动两扇玻璃门；拖动空白处可 360° 环绕、上下调整视角。'],
  ['手机重力', '手机点击「开启重力」并允许访问后，倾斜或左右摇动手机带动风铃。需设备与浏览器支持。'],
  ['让一片叶落下', '点击或轻触顶部枫叶，或按 D 键生成落叶；每分钟也会自然飘落一片。'],
  ['看四季与光影', '枫叶按真实日期由绿转红、春日回绿；枝叶与风铃投影随摆动变化。'],
  ['重新开始', '「重置场景」恢复视角、推门与风铃，保留风力、音色和声音设置。'],
];

const guide = document.createElement('div');
guide.className = 'feature-guide';
guide.innerHTML = `
  <button class="guide-trigger" type="button" aria-label="功能说明" title="功能说明" aria-expanded="false" aria-controls="feature-guide-panel">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>
  </button>
  <section id="feature-guide-panel" class="guide-panel" aria-labelledby="guide-title" hidden>
    <div class="guide-heading"><div><span class="guide-eyebrow">WIND CHIMES · GUIDE</span><h2 id="guide-title">听风，可以这样玩</h2></div><button class="guide-close" type="button" aria-label="关闭功能说明">×</button></div>
    <p class="guide-intro">拨一拨，听一听，把片刻留给风。</p>
    <dl class="guide-features">${features.map(([title, description], index) => `<div><dt><span>${String(index + 1).padStart(2, '0')}</span>${title}</dt><dd>${description}</dd></div>`).join('')}</dl>
    <div class="guide-qr"><img src="/mobile-access-qr.svg" width="112" height="112" alt="扫码访问听风手机版"/><div><h3>把风铃带到手机上</h3><p>扫码打开，试试倾斜与摇动。</p><a href="https://windchimes.yotooapp.com">windchimes.yotooapp.com</a></div></div>
  </section>`;
document.querySelector('#app').append(guide);
const trigger = guide.querySelector('.guide-trigger');
const panel = guide.querySelector('.guide-panel');
function setOpen(open, restoreFocus = false) {
  panel.hidden = !open;
  trigger.setAttribute('aria-expanded', String(open));
  if (restoreFocus) trigger.focus();
}
trigger.addEventListener('click', () => setOpen(panel.hidden));
guide.querySelector('.guide-close').addEventListener('click', () => setOpen(false, true));
document.addEventListener('pointerdown', event => {
  if (!guide.contains(event.target)) setOpen(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !panel.hidden) setOpen(false, true);
});
guide.addEventListener('focusout', event => {
  if (event.relatedTarget && !guide.contains(event.relatedTarget)) setOpen(false);
});
