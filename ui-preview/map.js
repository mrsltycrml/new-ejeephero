(() => {
  'use strict';

  // The preview uses the outbound trace in src/constants/route1RoundTrip.ts.
  // Geometry © OpenStreetMap contributors, ODbL 1.0.
  const buendiaRoute = [
    [121.0353314, 14.555717], [121.0344306, 14.5566508], [121.0321575, 14.5593255],
    [121.0300644, 14.5610651], [121.0281673, 14.5620699], [121.0261061, 14.5627079],
    [121.0240274, 14.5629187], [121.0222873, 14.5628661], [121.0222345, 14.5630664],
    [121.0222809, 14.5633565], [121.0235811, 14.5666495], [121.0271051, 14.5653383],
    [121.0293216, 14.5644399], [121.0305542, 14.5669736], [121.0307181, 14.5674117],
    [121.0307636, 14.568164], [121.0308934, 14.5684889], [121.0319153, 14.5695138],
    [121.0321339, 14.5697969], [121.032167, 14.5699542], [121.0321175, 14.5701515],
    [121.0319041, 14.5703953], [121.0317216, 14.5704745], [121.031435, 14.5704998],
    [121.0312517, 14.5704608], [121.0289924, 14.5725629], [121.0322831, 14.5758109],
    [121.0331487, 14.5766643], [121.0332433, 14.5766934], [121.0336503, 14.576465],
    [121.0339754, 14.5764082], [121.0343128, 14.5764739], [121.0346977, 14.5767199],
    [121.0348756, 14.5770442], [121.0349017, 14.577491], [121.0347478, 14.5778625],
    [121.0344662, 14.5781694], [121.0341395, 14.5783517], [121.0339121, 14.5784195],
    [121.0335633, 14.5784236], [121.0331516, 14.5782172], [121.0328832, 14.5778941],
    [121.0328151, 14.5774393], [121.0331371, 14.5767939],
  ];

  const bounds = { west: 121.006, north: 14.591, east: 121.052, south: 14.545 };
  const reference = [121.0289, 14.5671];
  const longitudeScale = Math.cos(reference[1] * Math.PI / 180);
  const routeHeight = 14.5784236 - buendiaRoute[0][1];
  const stops = {
    buendia: { index: 0, name: 'MRT Buendia', side: 'right' },
    jupiter: { index: 4, name: 'Jupiter Street', side: 'bottom' },
    estrella: { index: 12, name: 'Lopez Drive', side: 'right' },
    cityhall: { index: 36, name: 'Mandaluyong City Hall', side: 'right' },
  };
  const districtLabels = [
    ['MANDALUYONG', 121.0349, 14.5833],
    ['PLAINVIEW', 121.0240, 14.5767],
    ['HULO', 121.0368, 14.5732],
    ['OLYMPIA', 121.0197, 14.5704],
    ['POBLACION', 121.0335, 14.5628],
    ['BEL-AIR', 121.0263, 14.5581],
    ['MAKATI', 121.0254, 14.5525],
    ['GUADALUPE VIEJO', 121.0421, 14.5628],
  ];

  const river = [
    [121.006, 14.573], [121.0137, 14.5753], [121.0196, 14.5743], [121.0241, 14.5726],
    [121.0282, 14.5705], [121.0317, 14.5695], [121.0356, 14.5684], [121.0380, 14.5681],
    [121.0406, 14.5697], [121.0438, 14.5719], [121.0472, 14.5728], [121.052, 14.5729],
  ];

  const mapSource = document.currentScript?.src;

  window.createTransitMap = (canvas) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return { setRoute() {}, zoom() {}, reset() {} };

    const image = new Image();
    let zoomLevel = 1;
    let from = 'buendia';
    let to = 'cityhall';
    let width = 0;
    let height = 0;
    let scale = 1;

    function point([longitude, latitude]) {
      return [
        width * (width < 500 ? 0.45 : 0.49) + (longitude - reference[0]) * longitudeScale * scale,
        height * (height < 420 ? 0.53 : 0.56) + (reference[1] - latitude) * scale,
      ];
    }

    function path(points) {
      ctx.beginPath();
      ctx.moveTo(...point(points[0]));
      for (const vertex of points.slice(1)) ctx.lineTo(...point(vertex));
    }

    function stroke(color, thickness) {
      ctx.strokeStyle = color;
      ctx.lineWidth = thickness;
      ctx.stroke();
    }

    function drawBackground() {
      ctx.fillStyle = '#e9efea';
      ctx.fillRect(0, 0, width, height);
      if (image.complete && image.naturalWidth) {
        const [x, y] = point([bounds.west, bounds.north]);
        const [right, bottom] = point([bounds.east, bounds.south]);
        ctx.drawImage(image, x, y, right - x, bottom - y);
        if (x > 0 || right < width) {
          const fade = ctx.createLinearGradient(x, 0, right, 0);
          const edge = Math.min(0.2, 75 / (right - x));
          fade.addColorStop(0, x > 0 ? '#e9efea' : '#e9efea00');
          fade.addColorStop(edge, '#e9efea00');
          fade.addColorStop(1 - edge, '#e9efea00');
          fade.addColorStop(1, right < width ? '#e9efea' : '#e9efea00');
          ctx.fillStyle = fade;
          ctx.fillRect(x, y, right - x, bottom - y);
        }
      } else {
        drawSchematic();
      }
    }

    function drawSchematic() {
      for (let row = 0; row < 23; row += 1) {
        const latitude = 14.547 + row * 0.002;
        for (let column = 0; column < 22; column += 1) {
          const longitude = 121.006 + column * 0.0022;
          if ((row * 11 + column * 17) % 13 > 9) {
            const [x, y] = point([longitude + 0.00033, latitude - 0.0003]);
            ctx.fillStyle = '#dce9db';
            ctx.fillRect(x, y, scale * 0.0011, scale * 0.0011);
          }
        }
        path([[121.006, latitude + 0.0031], [121.0198, latitude], [121.033, latitude - 0.0012], [121.052, latitude + 0.0045]]);
        stroke('#f9fbf8', row % 4 === 0 ? 2.5 : 1.4);
      }
      for (let column = 0; column < 26; column += 1) {
        const longitude = 121.005 + column * 0.0019;
        path([[longitude - 0.002, 14.545], [longitude, 14.560], [longitude + 0.0005, 14.577], [longitude - 0.003, 14.591]]);
        stroke('#f9fbf8', column % 5 === 0 ? 2.5 : 1.4);
      }

      path(river);
      stroke('#c5dedc', Math.max(12, scale * 0.00115));
      stroke('#cce3df', Math.max(9, scale * 0.00094));

      path(buendiaRoute);
      stroke('#f9fbf8', 7);
    }

    function drawLabels() {
      if (width < 320) return;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `650 ${width < 500 ? 8 : 10}px system-ui, sans-serif`;
      ctx.letterSpacing = width < 500 ? '0.6px' : '1.25px';
      ctx.fillStyle = '#687e71';
      for (const [name, longitude, latitude] of districtLabels) {
        if (width < 500 && !['HULO', 'POBLACION', 'PLAINVIEW', 'MAKATI'].includes(name)) continue;
        if (name === 'GUADALUPE VIEJO' && scale < 12000) continue;
        const [x, y] = point([longitude, latitude]);
        if (y < 72 || y > height - 30) continue;
        ctx.fillText(name, x, y);
      }
      ctx.letterSpacing = '0px';
      const [x, y] = point([121.0391, 14.5687]);
      ctx.font = 'italic 11px Georgia, serif';
      ctx.fillStyle = '#578687';
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.24);
      ctx.fillText('Pasig River', 0, 0);
      ctx.restore();
    }

    function drawRoute() {
      const first = Math.min(stops[from].index, stops[to].index);
      const last = Math.max(stops[from].index, stops[to].index);
      path(buendiaRoute);
      stroke('#f8fbf8', 10);
      stroke('#7aa995', 4.5);

      path(buendiaRoute.slice(first, last + 1));
      stroke('#ffffff', 9.5);
      stroke('#106344', 5.5);

      for (const [key, stop] of Object.entries(stops)) {
        const [x, y] = point(buendiaRoute[stop.index]);
        const selected = key === from || key === to;
        const radius = selected ? 10 : 4.5;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fillStyle = selected ? '#106344' : '#ffffff';
        ctx.fill();
        stroke(selected ? '#ffffff' : '#106344', 2.25);

        if (selected) {
          ctx.beginPath();
          ctx.arc(x, y, 3.15, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
        }

        if (selected || width >= 680) drawStopLabel(stop, x, y, selected);
      }
    }

    function drawStopLabel(stop, x, y, selected) {
      ctx.font = `650 ${width < 500 ? 10 : 12}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const labelWidth = ctx.measureText(stop.name).width + (selected ? 19 : 14);
      const labelHeight = selected ? 25 : 21;
      const rightInset = y > height - 164 ? 67 : 8;
      let labelX = x + (selected ? 16 : 10);
      let labelY = y - labelHeight / 2;
      if (stop.side === 'bottom') {
        labelX = x - labelWidth / 2;
        labelY = y + 12;
      } else if (labelX + labelWidth > width - rightInset) {
        labelX = x - labelWidth - (selected ? 16 : 10);
      }
      if (labelX < 8 || labelY < 12 || labelX + labelWidth > width - 8 || labelY + labelHeight > height - 8) return;

      ctx.beginPath();
      ctx.roundRect(labelX, labelY, labelWidth, labelHeight, selected ? 8 : 6);
      ctx.fillStyle = selected ? '#ffffff' : 'rgba(250, 252, 249, 0.92)';
      if (selected) {
        ctx.shadowColor = '#24403020';
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 2;
      }
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = selected ? '#173d2d' : '#416955';
      ctx.fillText(stop.name, labelX + (selected ? 9.5 : 7), labelY + labelHeight / 2);
    }

    function render() {
      ({ width, height } = canvas.getBoundingClientRect());
      if (!width || !height) return;

      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const pixelWidth = Math.round(width * pixelRatio);
      const pixelHeight = Math.round(height * pixelRatio);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      scale = Math.min(height * (height < 420 ? 0.61 : 0.68) / routeHeight, width / 0.024) * zoomLevel;

      drawBackground();
      drawLabels();
      drawRoute();
    }

    new ResizeObserver(render).observe(canvas);
    image.addEventListener('load', render);
    if (mapSource) image.src = new URL('basemap.webp', mapSource).href;
    render();

    return {
      setRoute(_id, selection = {}) {
        from = Object.hasOwn(stops, selection.from) ? selection.from : 'buendia';
        to = Object.hasOwn(stops, selection.to) ? selection.to : 'cityhall';
        render();
      },
      zoom(delta) {
        zoomLevel = Math.min(1.7, Math.max(0.7, zoomLevel * 1.23 ** Math.sign(delta)));
        render();
      },
      reset() {
        zoomLevel = 1;
        render();
      },
    };
  };
})();
