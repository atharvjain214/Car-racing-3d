/* Speedometer dial: arc path, ticks, labels and needle. */

export function buildSpeedometer(dom, { arcStart, arcEnd, max }) {
  function polar(angleDeg, radius) {
    const a = (angleDeg * Math.PI) / 180;
    return [130 + Math.sin(a) * radius, 130 - Math.cos(a) * radius];
  }

  function arcPath(radius) {
    const [sx, sy] = polar(arcStart, radius);
    const [ex, ey] = polar(arcEnd, radius);
    return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${radius} ${radius} 0 1 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
  }

  const d = arcPath(111);
  dom.speedArcBg.setAttribute('d', d);
  dom.speedArc.setAttribute('d', d);
  dom.speedArcBg.style.strokeDasharray = 'none';
  const length = dom.speedArc.getTotalLength();
  dom.speedArc.style.strokeDasharray = `${length}`;
  dom.speedArc.style.strokeDashoffset = `${length}`;

  const ns = 'http://www.w3.org/2000/svg';
  for (let v = 0; v <= max; v += 10) {
    const ang = arcStart + (v / max) * (arcEnd - arcStart);
    const major = v % 20 === 0;
    const [x1, y1] = polar(ang, major ? 107 : 103.5);
    const [x2, y2] = polar(ang, major ? 95 : 99.5);
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', x1.toFixed(2));
    line.setAttribute('y1', y1.toFixed(2));
    line.setAttribute('x2', x2.toFixed(2));
    line.setAttribute('y2', y2.toFixed(2));
    line.setAttribute('class', major ? 'tick-major' : 'tick-minor');
    dom.speedTicks.appendChild(line);

    if (major) {
      const [lx, ly] = polar(ang, 81);
      const text = document.createElementNS(ns, 'text');
      text.setAttribute('x', lx.toFixed(2));
      text.setAttribute('y', ly.toFixed(2));
      text.setAttribute('class', v >= 220 ? 'tick-label red' : 'tick-label');
      text.textContent = String(v);
      dom.speedTicks.appendChild(text);
    }
  }
  dom.needle.setAttribute('transform', `rotate(${arcStart} 130 130)`);

  return { get arcLength() { return length; } };
}
