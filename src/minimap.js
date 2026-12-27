/* Live track map: circuit outline, start line, player, rival and online cars. */

export function createMinimap(canvas, track) {
  if (!canvas) return { draw() {} };
  const g = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of track.points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  const pad = 24;
  const s = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxZ - minZ));
  const ox = (w - (maxX - minX) * s) / 2;
  const oz = (h - (maxZ - minZ) * s) / 2;
  // +z points up on the map so the start straight sits at the bottom
  const map = (x, z) => [ox + (x - minX) * s, oz + (maxZ - z) * s];
  const path = track.points.map((p) => map(p.x, p.z));
  const start = map(track.points[0].x, track.points[0].z);
  let last = -1;

  function draw(now, { player, rival, remotes, paintOf }) {
    if (now - last < 0.045) return;
    last = now;
    g.clearRect(0, 0, w, h);
    g.lineJoin = 'round';
    g.lineCap = 'round';

    g.beginPath();
    path.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.strokeStyle = 'rgba(4, 8, 18, 0.92)';
    g.lineWidth = 16;
    g.stroke();
    g.strokeStyle = 'rgba(150, 190, 255, 0.34)';
    g.lineWidth = 10;
    g.stroke();
    g.strokeStyle = 'rgba(102, 242, 255, 0.8)';
    g.lineWidth = 2.2;
    g.stroke();

    // start / finish tick
    g.fillStyle = '#ffffff';
    g.fillRect(start[0] - 4, start[1] - 4, 8, 8);

    // online racers
    for (const rc of remotes.values()) {
      const [x, y] = map(rc.x, rc.z);
      g.beginPath();
      g.arc(x, y, 4.8, 0, Math.PI * 2);
      g.fillStyle = paintOf(rc.paintId);
      g.fill();
      g.lineWidth = 1.4;
      g.strokeStyle = 'rgba(0, 0, 0, 0.72)';
      g.stroke();
    }

    // rival
    const [rx, ry] = map(rival.x, rival.z);
    g.beginPath();
    g.arc(rx, ry, 5.4, 0, Math.PI * 2);
    g.fillStyle = '#3b9bff';
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = 'rgba(0, 0, 0, 0.72)';
    g.stroke();

    // player with a soft pulse
    const [px, py] = map(player.x, player.z);
    g.beginPath();
    g.arc(px, py, 8.5 + Math.sin(now * 6) * 1.6, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255, 150, 70, 0.26)';
    g.fill();
    g.beginPath();
    g.arc(px, py, 5.8, 0, Math.PI * 2);
    g.fillStyle = '#ffb347';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = '#ffffff';
    g.stroke();
  }

  return { draw };
}
