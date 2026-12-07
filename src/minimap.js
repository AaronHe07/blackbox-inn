import { CONFIG } from './data/config.js';
import { routes } from './scenery.js';
import { LAKE } from './terrain.js';
import { t } from './i18n/index.js';

// North-up schematic of the fictional game world (x east, z south).
export const MAP_SIZE = Object.freeze({ width: 180, height: 140 });
export const projectMap = (x, z) => ({ x: 90 + x * 0.73, y: 72 + z * 0.73 });
export const mapSites = CONFIG.locations.map(site => ({ site, ...projectMap(site.x, site.z) }));
export function markerBearing(yaw) { return 180 - yaw * 180 / Math.PI; }

const ns = 'http://www.w3.org/2000/svg';
function svg(tag, attrs) {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}
const points = list => list.map(({x,z}) => { const p = projectMap(x,z); return `${p.x.toFixed(2)},${p.y.toFixed(2)}`; }).join(' ');
const contour = coordinates => points(coordinates.map(([x,z]) => ({x,z})));

export class Minimap {
  constructor(root, onTravel) {
    this.root = root;
    this.board = root.querySelector('#minimapBoard');
    this.toggle = root.querySelector('#minimapToggle');
    this.tooltip = root.querySelector('#minimapTooltip');
    this.buttons = new Map(); this.focusSite = null;
    const layer = root.querySelector('svg'), lake = projectMap(LAKE.x, LAKE.z);
    layer.append(svg('ellipse', { cx: lake.x, cy: lake.y, rx: LAKE.rx * .73, ry: LAKE.rz * .73, class: 'mini-lake' }));
    for (const line of [
      [[-103,-13],[-82,-32],[-64,-50],[-45,-63],[-22,-66],[1,-82],[27,-89],[58,-76],[83,-59],[106,-50]],
      [[-105,4],[-71,-11],[-51,-34],[-33,-41],[-9,-43],[18,-55],[39,-57],[73,-38],[104,-28]],
      [[-109,25],[-81,26],[-55,17],[-21,0],[12,-3],[39,4],[83,20],[106,10]],
      [[-106,70],[-73,83],[-38,84],[1,71],[30,73],[70,58],[108,64]],
    ]) layer.append(svg('polyline', { points: contour(line), class: 'mini-contour' }));
    for (const route of routes) layer.append(svg('polyline', { points: points(route.points), class: `mini-path mini-${route.kind}` }));
    for (const { site, x, y } of mapSites) {
      const button = document.createElement('button'); button.type = 'button';
      button.dataset.site = site.id; button.dataset.kind = site.kind; button.className = 'minimap-marker';
      button.style.left = `${x / MAP_SIZE.width * 100}%`; button.style.top = `${y / MAP_SIZE.height * 100}%`;
      const mark = document.createElement('i'); mark.setAttribute('aria-hidden', 'true'); button.append(mark);
      button.onclick = () => onTravel(site);
      for (const event of ['pointerenter', 'focus']) button.addEventListener(event, () => this.showName(site));
      for (const event of ['pointerleave', 'blur']) button.addEventListener(event, () => this.showName(null));
      this.board.append(button); this.buttons.set(site.id, button);
    }
    this.player = root.querySelector('#miniPlayer');
    this.toggle.onclick = () => {
      const collapse = !this.board.hidden; this.board.hidden = collapse;
      root.classList.toggle('collapsed', collapse); this.showName(null);
      this.localize();
    };
    this.localize();
  }
  showName(site) {
    this.focusSite = site;
    this.tooltip.textContent = site?.name ?? '';
    this.tooltip.hidden = !site;
  }
  setRoom(value) {
    for (const button of this.buttons.values()) button.disabled = value;
    this.root.classList.toggle('map-in-room', value);
    this.showName(null);
  }
  localize() {
    const key = this.board.hidden ? 'map.expand' : 'map.collapse';
    this.toggle.setAttribute('aria-expanded', String(!this.board.hidden));
    this.toggle.setAttribute('aria-label', t(key)); this.toggle.title = t(key);
    for (const { site } of mapSites) {
      const button = this.buttons.get(site.id);
      button.title = site.name; button.setAttribute('aria-label', t('map.travel', { name: site.name }));
    }
    this.showName(this.focusSite);
  }
  update(position, yaw, visited, current) {
    const { x, y } = projectMap(position.x, position.z);
    this.player.style.left = `${Math.min(176, Math.max(4,x)) / MAP_SIZE.width * 100}%`;
    this.player.style.top = `${Math.min(136, Math.max(4,y)) / MAP_SIZE.height * 100}%`;
    this.player.style.setProperty('--bearing', `${markerBearing(yaw)}deg`);
    if (this.lastCurrent === current && this.lastVisited === visited.size) return;
    this.lastCurrent = current; this.lastVisited = visited.size;
    for (const [id, button] of this.buttons) {
      button.classList.toggle('visited', visited.has(id));
      button.classList.toggle('current', id === current);
      if (id === current) button.setAttribute('aria-current', 'location');
      else button.removeAttribute('aria-current');
    }
  }
}
