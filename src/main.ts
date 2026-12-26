import './styles.css';
import { App } from './ui/App';

/** True when the browser can create a WebGL 2 context, which three.js needs for the 3D views. */
function hasWebGl(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null;
  } catch {
    return false;
  }
}

function showNoWebGl(): void {
  const note = document.createElement('div');
  note.className = 'no-webgl';
  note.setAttribute('role', 'alert');
  note.innerHTML =
    '<strong>This browser has 3D graphics turned off.</strong>' +
    '<span>Foldwing flies the plane in 3D with WebGL. Turn on hardware acceleration in your browser settings, ' +
    'or open this page in another browser.</span>';
  document.body.prepend(note);
}

if (hasWebGl()) {
  try {
    new App();
  } catch (err) {
    // three.js throws here when the GPU refuses a context after all.
    console.error(err);
    showNoWebGl();
  }
} else {
  showNoWebGl();
}
