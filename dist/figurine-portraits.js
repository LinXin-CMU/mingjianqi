import * as THREE from './vendor/three.module.js';
import { createSectFigurine, SECT_VISUALS } from './sect-figurines.js';
import { CanvasToonRenderer } from './canvas-toon-renderer.js';

const portraits = new Map();
let started = false;
export const figurinePortrait = role => portraits.get(role) || '';

// Render previews from the same original meshes as the battlefield.
export function warmFigurinePortraits(onReady) {
  if (started) return;
  started = true;
  const renderer = new CanvasToonRenderer();
  const portraitWidth = 180, portraitHeight = 224;
  renderer.setSize(portraitWidth,portraitHeight,false); renderer.setPixelRatio(1); renderer.setClearColor(0x000000,0);
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-.7,.7,.90,-.85,.1,20);
  scene.add(new THREE.HemisphereLight(0xeaf3ff,0x899384,1.55));
  const sun = new THREE.DirectionalLight(0xfff7e7,2.1); sun.position.set(6,8,5);scene.add(sun);
  // Models face +X. A shallow, near-front view keeps both eyes readable and
  // reveals the animal body's depth without looking down onto its hat.
  camera.position.set(6,2.15,2.1);camera.lookAt(0,.60,0);camera.updateMatrixWorld(true);
  const roles=Object.keys(SECT_VISUALS);
  function next(){
    const role=roles.shift();
    if(!role){renderer.dispose();return;}
    const figure=createSectFigurine(role);scene.add(figure);
    figure.updateMatrixWorld(true);
    // Use the actual projected silhouette instead of the corners of a world
    // bounding box: the tall crown and wide leaf stay whole without adding
    // empty diagonal padding that would unnecessarily shrink the face.
    const toCamera=new THREE.Matrix4(),point=new THREE.Vector3();
    let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
    figure.traverseVisible(mesh=>{
      const positions=mesh.geometry?.getAttribute('position');if(!positions)return;
      toCamera.multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld);
      for(let i=0;i<positions.count;i++){
        point.fromBufferAttribute(positions,i).applyMatrix4(toCamera);
        left=Math.min(left,point.x);right=Math.max(right,point.x);bottom=Math.min(bottom,point.y);top=Math.max(top,point.y);
      }
    });
    // Fit the complete model, including Zixia's tall crown and Taixu's wide
    // leaf hat. A tall frame uses the card's spare vertical room for the crown;
    // wider animal bodies are still limited only by the portrait's width.
    left-=.025;right+=.025;bottom-=.025;top+=.025;
    const cx=(left+right)/2,cy=(bottom+top)/2,aspect=portraitWidth/portraitHeight;
    if((right-left)/(top-bottom)>aspect){const h=(right-left)/aspect/2;bottom=cy-h;top=cy+h;}
    else{const w=(top-bottom)*aspect/2;left=cx-w;right=cx+w;}
    Object.assign(camera,{left,right,top,bottom});camera.updateProjectionMatrix();
    try{renderer.render(scene,camera);portraits.set(role,renderer.domElement.toDataURL('image/png'));onReady(role,portraits.get(role));}
    catch{/* The original Xinfa icon remains a useful placeholder. */}
    scene.remove(figure);setTimeout(next,0);
  }
  setTimeout(next,0);
}
