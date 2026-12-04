import * as THREE from './vendor/three.module.js';

/** A CPU-only renderer for environments that do not expose WebGL.
 * It consumes the same Three meshes, transforms and camera as the primary
 * renderer. An actual depth buffer, rather than DOM ordering, keeps the large
 * board faces, pillars and tiny figurine details correctly occluded.
 */
export class CanvasToonRenderer {
  constructor({ canvas, alpha = true } = {}) {
    this.domElement = canvas || document.createElement('canvas');
    this._context = this.domElement.getContext('2d', { alpha, willReadFrequently: false });
    if (!this._context) throw new Error('Canvas 2D is unavailable');
    this.isSoftwareRenderer = true;
    this.isCanvasToonRenderer = true;
    this.shadowMap = { enabled: false, type: null };
    this.outputColorSpace = THREE.SRGBColorSpace;
    this.info = { render: { calls: 0, triangles: 0, faces: 0, milliseconds: 0 } };
    this._clearColor = new THREE.Color(0x000000);
    this._clearAlpha = alpha ? 0 : 1;
    this._pixelRatio = 1;
    this._width = this._height = 1;
    this._geometry = new WeakMap();
    this._palette = new WeakMap();
    this._projection = new THREE.Matrix4();
    this._matrix = new THREE.Matrix4();
    this._normalMatrix = new THREE.Matrix3();
    this._light = new THREE.Vector3(-.45, .78, .43).normalize();
    this._temporary = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._transparent = [];
    this._recordPool = [];
    this._poolCursor = 0;
    this._disposed = false;
    this.setSize(1, 1, false);
  }

  setClearColor(color, alpha = 1) {
    this._clearColor.set(color); this._clearAlpha = Math.max(0, Math.min(1, alpha));
    return this;
  }
  setPixelRatio(ratio) {
    // Bounded resolution keeps this emergency rendering path responsive on
    // mobile software-only browsers; projection and DOM targeting stay exact.
    this._pixelRatio = Math.max(.5, Math.min(1, Number(ratio) || 1));
    this.setSize(this._width, this._height, false);
    return this;
  }
  getPixelRatio() { return this._pixelRatio; }
  getContext() { return this._context; }
  setSize(width, height, updateStyle = true) {
    this._width = Math.max(1, Number(width) || 1); this._height = Math.max(1, Number(height) || 1);
    const ratio = Math.min(this._pixelRatio, 1000 / Math.max(this._width, this._height));
    const w = Math.max(1, Math.round(this._width * ratio)), h = Math.max(1, Math.round(this._height * ratio));
    if (w !== this.domElement.width || h !== this.domElement.height || !this._image) {
      this.domElement.width = w; this.domElement.height = h;
      this._image = this._context.createImageData(w, h);
      this._pixels = new Uint32Array(this._image.data.buffer);
      this._depth = new Float32Array(w * h);
    }
    if (updateStyle) {
      this.domElement.style.width = this._width + 'px';
      this.domElement.style.height = this._height + 'px';
    }
    return this;
  }
  getSize(target) { return target.set(this._width, this._height); }
  dispose() {
    this._disposed = true; this._geometry = new WeakMap(); this._palette = new WeakMap();
    this._transparent.length = this._recordPool.length = 0;
    this._image = this._pixels = this._depth = null;
  }

  _geometryData(geometry) {
    const position = geometry.attributes.position;
    if (!position) return null;
    let data = this._geometry.get(geometry);
    if (data && data.version === position.version && data.position === position.array && data.index === geometry.index?.array) return data;
    const index = geometry.index?.array || null;
    const count = Math.floor((index ? index.length : position.count) / 3);
    const normals = new Float32Array(count * 3), sourceNormals = geometry.attributes.normal;
    const p = position.array, stride = position.itemSize;
    for (let f = 0; f < count; f++) {
      const a = index ? index[f * 3] : f * 3, b = index ? index[f * 3 + 1] : f * 3 + 1, c = index ? index[f * 3 + 2] : f * 3 + 2;
      let nx, ny, nz;
      if (sourceNormals) {
        const n = sourceNormals.array, s = sourceNormals.itemSize;
        nx = n[a*s]+n[b*s]+n[c*s]; ny = n[a*s+1]+n[b*s+1]+n[c*s+1]; nz = n[a*s+2]+n[b*s+2]+n[c*s+2];
      } else {
        const ux=p[b*stride]-p[a*stride],uy=p[b*stride+1]-p[a*stride+1],uz=p[b*stride+2]-p[a*stride+2];
        const vx=p[c*stride]-p[a*stride],vy=p[c*stride+1]-p[a*stride+1],vz=p[c*stride+2]-p[a*stride+2];
        nx=uy*vz-uz*vy;ny=uz*vx-ux*vz;nz=ux*vy-uy*vx;
      }
      const length = Math.hypot(nx,ny,nz)||1;
      normals[f*3]=nx/length;normals[f*3+1]=ny/length;normals[f*3+2]=nz/length;
    }
    data={position:p,stride,index,count,normals,version:position.version,projected:new Float32Array(position.count*4)};
    this._geometry.set(geometry,data);
    return data;
  }

  _materialPalette(material) {
    const c=material.color || this._clearColor, e=material.emissive;
    const signature=[c.r,c.g,c.b,e?.r||0,e?.g||0,e?.b||0,material.emissiveIntensity||0,!!material.userData?.softToon].join(',');
    let cache=this._palette.get(material);
    if(cache?.signature===signature)return cache.colors;
    const base=c.clone().convertLinearToSRGB();
    const colors=[];
    // The animal figurines use a higher fill level to keep cream faces and
    // pastel fur legible from either team direction. Stone keeps its contrast.
    const levels=material.userData?.softToon?[.80,.92,1.03,1]:[.60,.82,1.03,1];
    for(const brightness of levels){
      const r=Math.max(0,Math.min(255,Math.round(base.r*255*brightness)));
      const g=Math.max(0,Math.min(255,Math.round(base.g*255*brightness)));
      const b=Math.max(0,Math.min(255,Math.round(base.b*255*brightness)));
      colors.push((255<<24)|(b<<16)|(g<<8)|r);
    }
    cache={signature,colors};this._palette.set(material,cache);return colors;
  }

  /** Scan a triangle in screen space. Depth is interpolated in NDC, matching
   * the hardware depth test. Transparent fragments use straight-alpha over.
   */
  _triangle(ax,ay,az,bx,by,bz,cx,cy,cz,color,opacity,depthTest,depthWrite) {
    const w=this.domElement.width,h=this.domElement.height;
    let minX=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)),maxX=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)-.5));
    let minY=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)),maxY=Math.min(h-1,Math.floor(Math.max(ay,by,cy)-.5));
    if(minX>maxX||minY>maxY)return;
    const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
    if(Math.abs(area)<.00001)return;
    const sign=area<0?-1:1, inv=1/area;
    const e0x=(by-cy)*sign,e0y=(cx-bx)*sign,e0c=(bx*cy-by*cx)*sign;
    const e1x=(cy-ay)*sign,e1y=(ax-cx)*sign,e1c=(cx*ay-cy*ax)*sign;
    const e2x=(ay-by)*sign,e2y=(bx-ax)*sign,e2c=(ax*by-ay*bx)*sign;
    // A shared diagonal belongs to exactly one triangle. In particular this
    // prevents a semi-transparent field quad from blending twice along it.
    const topLeft=(dx,dy)=>dy*sign<0||(dy===0&&dx*sign>0);
    const bias0=topLeft(cx-bx,cy-by)?-.000001:.000001;
    const bias1=topLeft(ax-cx,ay-cy)?-.000001:.000001;
    const bias2=topLeft(bx-ax,by-ay)?-.000001:.000001;
    const zx=((by-cy)*az+(cy-ay)*bz+(ay-by)*cz)*inv;
    const zy=((cx-bx)*az+(ax-cx)*bz+(bx-ax)*cz)*inv;
    const zc=((bx*cy-by*cx)*az+(cx*ay-cy*ax)*bz+(ax*by-ay*bx)*cz)*inv;
    const pixels=this._pixels,depth=this._depth, opaque=opacity>=.999;
    const sr=color&255,sg=(color>>>8)&255,sb=(color>>>16)&255;
    const oneMinus=1-opacity;
    for(let y=minY;y<=maxY;y++){
      const py=y+.5,px=minX+.5;
      let e0=e0x*px+e0y*py+e0c,e1=e1x*px+e1y*py+e1c,e2=e2x*px+e2y*py+e2c;
      let z=zx*px+zy*py+zc,index=y*w+minX;
      for(let x=minX;x<=maxX;x++,index++,e0+=e0x,e1+=e1x,e2+=e2x,z+=zx){
        if(e0<bias0||e1<bias1||e2<bias2||z< -1||z>1||(depthTest&&z>depth[index]+.000001))continue;
        if(opaque)pixels[index]=color;
        else{
          const dst=pixels[index],da=(dst>>>24)/255,oa=opacity+da*oneMinus;
          if(oa<=0)continue;
          const keep=da*oneMinus;
          const r=Math.round((sr*opacity+(dst&255)*keep)/oa),g=Math.round((sg*opacity+((dst>>>8)&255)*keep)/oa),b=Math.round((sb*opacity+((dst>>>16)&255)*keep)/oa);
          pixels[index]=(Math.round(oa*255)<<24)|(b<<16)|(g<<8)|r;
        }
        if(depthWrite)depth[index]=z;
      }
    }
  }

  render(scene,camera) {
    if(this._disposed)return;
    const start=performance.now(),stats=this.info.render;
    stats.calls=stats.triangles=stats.faces=0;
    scene.updateMatrixWorld();camera.updateMatrixWorld();
    this._projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const background=scene.background?.isColor?scene.background:this._clearColor;
    const clear=background.clone().convertLinearToSRGB(),alpha=scene.background?.isColor?1:this._clearAlpha;
    this._pixels.fill((Math.round(alpha*255)<<24)|(Math.round(clear.b*255)<<16)|(Math.round(clear.g*255)<<8)|Math.round(clear.r*255));
    this._depth.fill(Infinity);this._transparent.length=0;this._poolCursor=0;
    scene.traverseVisible(object=>{
      if(object.isDirectionalLight){
        object.getWorldPosition(this._light);object.target.getWorldPosition(this._target);this._light.sub(this._target).normalize();
      }
    });
    scene.traverseVisible(mesh=>{
      if(!mesh.isMesh||!mesh.geometry||mesh.material?.visible===false||!mesh.layers.test(camera.layers))return;
      const data=this._geometryData(mesh.geometry);if(!data)return;
      const m=this._matrix.multiplyMatrices(this._projection,mesh.matrixWorld).elements;
      const p=data.position,projected=data.projected,halfW=this.domElement.width/2,halfH=this.domElement.height/2;
      for(let i=0,j=0;i<p.length;i+=data.stride,j+=4){
        const x=p[i],y=p[i+1],z=p[i+2],cw=m[3]*x+m[7]*y+m[11]*z+m[15];
        const reciprocal=cw?1/cw:0;
        projected[j]=((m[0]*x+m[4]*y+m[8]*z+m[12])*reciprocal+1)*halfW;
        projected[j+1]=(1-(m[1]*x+m[5]*y+m[9]*z+m[13])*reciprocal)*halfH;
        projected[j+2]=(m[2]*x+m[6]*y+m[10]*z+m[14])*reciprocal;projected[j+3]=cw;
      }
      const n=this._normalMatrix.getNormalMatrix(mesh.matrixWorld).elements,l=this._light;
      let lx=n[0]*l.x+n[1]*l.y+n[2]*l.z,ly=n[3]*l.x+n[4]*l.y+n[5]*l.z,lz=n[6]*l.x+n[7]*l.y+n[8]*l.z;
      const ll=Math.hypot(lx,ly,lz)||1;lx/=ll;ly/=ll;lz/=ll;
      const mirrored=mesh.matrixWorld.determinant()<0;
      const draw=mesh.geometry.drawRange||{start:0,count:Infinity};
      const groups=Array.isArray(mesh.material)?mesh.geometry.groups:[{start:0,count:data.count*3,materialIndex:0}];
      for(const group of groups){
        const mat=Array.isArray(mesh.material)?mesh.material[group.materialIndex]:mesh.material;
        if(!mat||mat.visible===false||mat.opacity<=0)continue;
        const colors=this._materialPalette(mat),basic=mat.isMeshBasicMaterial,opacity=Math.max(0,Math.min(1,mat.opacity??1));
        const first=Math.max(0,Math.ceil(Math.max(draw.start,group.start)/3));
        const last=Math.min(data.count,Math.floor(Math.min(draw.start+draw.count,group.start+group.count)/3));
        stats.calls++;stats.triangles+=last-first;
        for(let f=first;f<last;f++){
          const ia=(data.index?data.index[f*3]:f*3)*4,ib=(data.index?data.index[f*3+1]:f*3+1)*4,ic=(data.index?data.index[f*3+2]:f*3+2)*4;
          const ax=projected[ia],ay=projected[ia+1],az=projected[ia+2],bx=projected[ib],by=projected[ib+1],bz=projected[ib+2],cx=projected[ic],cy=projected[ic+1],cz=projected[ic+2];
          if(projected[ia+3]<=0||projected[ib+3]<=0||projected[ic+3]<=0)continue;
          if((az< -1&&bz< -1&&cz< -1)||(az>1&&bz>1&&cz>1)||(ax<0&&bx<0&&cx<0)||(ay<0&&by<0&&cy<0)||(ax>halfW*2&&bx>halfW*2&&cx>halfW*2)||(ay>halfH*2&&by>halfH*2&&cy>halfH*2))continue;
          const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax),front=mirrored?area>0:area<0;
          if(Math.abs(area)<.0001||(mat.side!==THREE.DoubleSide&&(mat.side===THREE.BackSide?front:!front)))continue;
          let color=colors[3];
          if(!basic){
            const dot=(data.normals[f*3]*lx+data.normals[f*3+1]*ly+data.normals[f*3+2]*lz)*(front?1:-1);
            color=colors[dot<.12?0:dot<.58?1:2];
          }
          stats.faces++;
          if(opacity<.999||mat.transparent){
            let record=this._recordPool[this._poolCursor];
            if(!record){record=new Float64Array(15);this._recordPool[this._poolCursor]=record;}this._poolCursor++;
            record[0]=ax;record[1]=ay;record[2]=az;record[3]=bx;record[4]=by;record[5]=bz;record[6]=cx;record[7]=cy;record[8]=cz;
            record[9]=color;record[10]=opacity;record[11]=mat.depthTest!==false?1:0;record[12]=mat.depthWrite!==false?1:0;record[13]=(az+bz+cz)/3;record[14]=mesh.renderOrder||0;
            this._transparent.push(record);
          } else this._triangle(ax,ay,az,bx,by,bz,cx,cy,cz,color,opacity,mat.depthTest!==false,mat.depthWrite!==false);
        }
      }
    });
    this._transparent.sort((a,b)=>a[14]-b[14]||b[13]-a[13]);
    for(const t of this._transparent)this._triangle(t[0],t[1],t[2],t[3],t[4],t[5],t[6],t[7],t[8],t[9],t[10],!!t[11],!!t[12]);
    this._context.putImageData(this._image,0,0);
    stats.milliseconds=performance.now()-start;
  }
}
