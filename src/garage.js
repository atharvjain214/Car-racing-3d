/* Garage panel: car cards with stat bars, paint swatches and a short blurb. */

export function createGarage({ dom, carSpecs, paints, findSpec, findPaint, carStatBars, onSelectCar, onSelectPaint }) {
  function render(selectedCarId, selectedPaintId) {
    const specNow = findSpec(selectedCarId);
    const paintNow = findPaint(selectedPaintId);

    dom.carList.innerHTML = '';
    for (const spec of carSpecs) {
      const selected = spec.id === selectedCarId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `car-card${selected ? ' selected' : ''}`;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(selected));
      btn.dataset.car = spec.id;

      const name = document.createElement('span');
      name.className = 'car-name';
      name.textContent = spec.name;
      const tag = document.createElement('span');
      tag.className = 'car-tag';
      tag.textContent = spec.tag;
      btn.append(name, tag);

      for (const [label, value] of carStatBars(spec)) {
        const bar = document.createElement('span');
        bar.className = 'stat-bar';
        const l = document.createElement('span');
        l.textContent = label;
        const trackEl = document.createElement('span');
        trackEl.className = 'track';
        const fill = document.createElement('span');
        fill.className = 'fill';
        fill.style.width = `${Math.round(value * 100)}%`;
        trackEl.appendChild(fill);
        bar.append(l, trackEl);
        btn.appendChild(bar);
      }

      btn.addEventListener('click', () => onSelectCar(spec.id));
      dom.carList.appendChild(btn);
    }

    dom.paintList.innerHTML = '';
    for (const p of paints) {
      const selected = p.id === selectedPaintId;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `swatch${selected ? ' selected' : ''}`;
      b.style.background = p.swatch;
      b.title = p.name;
      b.setAttribute('aria-label', p.name);
      b.setAttribute('aria-pressed', String(selected));
      b.dataset.paint = p.id;
      b.addEventListener('click', () => onSelectPaint(p.id));
      dom.paintList.appendChild(b);
    }

    dom.carBlurb.textContent = `${specNow.name} in ${paintNow.name}. ${specNow.tag}. Each car has its own shape, paint and driving stats.`;
    dom.garageBtnCar.textContent = specNow.name;
  }

  return { render };
}
