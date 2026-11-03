/* ==========================================================================
   Proof in the field, on the Smart Agriculture System page: Malaysia as a
   terrain model in one WebGL canvas, then a real site, then the ground under it.

   No libraries. A general 3D library would weigh more than every photograph on
   the page. The geometry is built offline from Natural Earth outlines and
   SRTM-derived terrain, both public domain, into assets/home-map.json. There is
   one point per state, put at the point furthest inside it by
   review/map-state-points.mjs. None of them is a site location.

   Requires site.js and scenes.js.
   ========================================================================== */
(function(){
'use strict';
var S=window.JPScenes;
if(!S) return;
var d=document, W=window, clamp=S.clamp, ss=S.ss, lerp=S.lerp, set=S.set, px=S.px, CALM=S.CALM, deskQ=S.deskQ;

/* ==========================================================================
   02  The map
   ========================================================================== */
var BASE=24, EXAG=13, FOVY=30*Math.PI/180;

function b64u8(s){ var b=atob(s), n=b.length, u=new Uint8Array(n); for(var i=0;i<n;i++) u[i]=b.charCodeAt(i); return u; }
function b64i16(s){ var u=b64u8(s); return new Int16Array(u.buffer, 0, u.length>>1); }

function persp(o,fovy,asp,n,f){
  var t=1/Math.tan(fovy/2), nf=1/(n-f);
  o[0]=t/asp;o[1]=0;o[2]=0;o[3]=0; o[4]=0;o[5]=t;o[6]=0;o[7]=0;
  o[8]=0;o[9]=0;o[10]=(f+n)*nf;o[11]=-1; o[12]=0;o[13]=0;o[14]=2*f*n*nf;o[15]=0;
}
function look(o,ex,ey,ez,tx,ty,tz){
  var zx=ex-tx, zy=ey-ty, zz=ez-tz, l=Math.sqrt(zx*zx+zy*zy+zz*zz)||1; zx/=l; zy/=l; zz/=l;
  var xx=zz, xz=-zx; l=Math.sqrt(xx*xx+xz*xz)||1; xx/=l; xz/=l;
  var yx=zy*xz, yy=zz*xx-zx*xz, yz=-zy*xx;
  o[0]=xx;o[1]=yx;o[2]=zx;o[3]=0; o[4]=0;o[5]=yy;o[6]=zy;o[7]=0;
  o[8]=xz;o[9]=yz;o[10]=zz;o[11]=0;
  o[12]=-(xx*ex+xz*ez); o[13]=-(yx*ex+yy*ey+yz*ez); o[14]=-(zx*ex+zy*ey+zz*ez); o[15]=1;
}
function mul(o,a,b){
  for(var c=0;c<4;c++) for(var r=0;r<4;r++)
    o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
}

var HP='#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';
var VS_T=[
  'attribute vec3 aP; attribute vec3 aN;',
  'uniform mat4 uM; uniform vec4 uBox;',
  'varying vec3 vN; varying vec2 vU; varying vec3 vW;',
  'void main(){ vN=aN; vW=aP; vU=vec2((aP.x-uBox.x)/uBox.z,(aP.z-uBox.y)/uBox.w); gl_Position=uM*vec4(aP,1.0); }'
].join('\n');
var FS_T=HP+[
  'uniform sampler2D uMask; uniform vec3 uEye; uniform vec3 uBg;',
  'uniform float uA; uniform float uSt; uniform float uFog; uniform float uBase; uniform float uRel;',
  'varying vec3 vN; varying vec2 vU; varying vec3 vW;',
  'float hs(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }',
  'float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);',
  '  return mix(mix(hs(i),hs(i+vec2(1.0,0.0)),f.x),mix(hs(i+vec2(0.0,1.0)),hs(i+vec2(1.0,1.0)),f.x),f.y); }',
  'void main(){',
  '  vec4 m=texture2D(uMask,vU);',
  '  if(m.r<0.5) discard;',
  '  vec3 n=normalize(vN);',
  '  float dif=max(dot(n,normalize(vec3(-0.52,0.80,-0.30))),0.0);',
  '  float rel=clamp((vW.y-uBase)/uRel,0.0,1.0);',
  '  vec3 c=mix(vec3(0.150,0.196,0.092),vec3(0.340,0.372,0.220),pow(rel,0.75));',
  '  float t=ns(vW.xz*0.085)*0.55+ns(vW.xz*0.5)*0.45;',
  '  c*=0.84+0.26*t;',
  '  c*=0.34+0.90*dif;',
  '  c=mix(c,c*1.22+vec3(0.075,0.052,0.012),m.g*uSt);',
  '  float f=1.0-exp(-length(vW-uEye)*uFog);',
  '  c=mix(c,uBg,clamp(f,0.0,0.9));',
  '  gl_FragColor=vec4(mix(uBg,c,uA),1.0);',
  '}'
].join('\n');
var VS_W=[
  'attribute vec3 aP; attribute vec2 aT;',
  'uniform mat4 uM; varying vec2 vT; varying vec3 vW;',
  'void main(){ vT=aT; vW=aP; gl_Position=uM*vec4(aP,1.0); }'
].join('\n');
var FS_W=HP+[
  'uniform vec3 uEye; uniform vec3 uBg; uniform float uA; uniform float uFog;',
  'varying vec2 vT; varying vec3 vW;',
  'void main(){',
  '  vec3 c=mix(vec3(0.040,0.052,0.028),vec3(0.150,0.180,0.098),vT.x)*vT.y;',
  '  float f=1.0-exp(-length(vW-uEye)*uFog);',
  '  c=mix(c,uBg,clamp(f,0.0,0.9));',
  '  gl_FragColor=vec4(mix(uBg,c,uA),1.0);',
  '}'
].join('\n');
var VS_L=[
  'attribute vec3 aP; attribute float aW;',
  'uniform mat4 uM; varying float vK; varying vec3 vW;',
  'void main(){ vK=aW; vW=aP; gl_Position=uM*vec4(aP,1.0); }'
].join('\n');
var FS_L=HP+[
  'uniform vec3 uC; uniform float uA; uniform vec3 uEye; uniform float uFog;',
  'varying float vK; varying vec3 vW;',
  'void main(){ float f=exp(-length(vW-uEye)*uFog*1.3); gl_FragColor=vec4(uC,uA*vK*f); }'
].join('\n');
var VS_S=[
  'attribute vec3 aP; attribute vec2 aK;',
  'uniform mat4 uM; uniform float uR; uniform float uS; uniform float uH; uniform float uMin;',
  'varying float vA;',
  'void main(){',
  '  vec4 c=uM*vec4(aP,1.0); gl_Position=c;',
  '  float on=clamp((uR-aK.x)*28.0,0.0,1.0);',
  '  float pop=1.0+1.4*on*clamp(1.0-(uR-aK.x)*9.0,0.0,1.0);',
  '  vA=on;',
  '  gl_PointSize=clamp(max(uS*(uH/max(c.w,1.0)),uMin)*pop*(1.0+aK.y*0.5),1.0,64.0);',
  '}'
].join('\n');
var FS_S=HP+[
  'uniform float uA; varying float vA;',
  'void main(){',
  '  vec2 q=gl_PointCoord*2.0-1.0; float r=dot(q,q);',
  '  float core=smoothstep(0.26,0.05,r);',
  '  float glow=exp(-r*3.2)*(1.0-smoothstep(0.7,1.0,r));',
  '  vec3 c=vec3(0.95,0.40,0.10)*glow*0.9+vec3(1.0,0.74,0.48)*core;',
  '  float a=clamp((core+glow*0.6)*vA*uA,0.0,1.0);',
  '  gl_FragColor=vec4(c*a,a);',
  '}'
].join('\n');

function compile(gl,type,src){
  var s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
function program(gl,vs,fs,attrs){
  var p=gl.createProgram();
  gl.attachShader(p,compile(gl,gl.VERTEX_SHADER,vs));
  gl.attachShader(p,compile(gl,gl.FRAGMENT_SHADER,fs));
  for(var i=0;i<attrs.length;i++) gl.bindAttribLocation(p,i,attrs[i]);
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  var u={}, n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);
  for(i=0;i<n;i++){ var info=gl.getActiveUniform(p,i); u[info.name]=gl.getUniformLocation(p,info.name); }
  return {p:p,u:u};
}
function buffer(gl,data,target){
  var b=gl.createBuffer(); target=target||gl.ARRAY_BUFFER;
  gl.bindBuffer(target,b); gl.bufferData(target,data,gl.STATIC_DRAW);
  return b;
}

function Map3D(canvas, data, mask, lite){
  var gl=canvas.getContext('webgl',{alpha:false,antialias:true,depth:true,stencil:false,powerPreference:'high-performance'})||
         canvas.getContext('experimental-webgl',{alpha:false,antialias:true});
  if(!gl) throw new Error('no webgl');
  this.gl=gl; this.canvas=canvas; this.lite=lite;
  this.P=new Float32Array(16); this.V=new Float32Array(16); this.M=new Float32Array(16);
  this.w=1; this.h=1; this.dpr=1; this.eye=[0,0,0]; this.D=1000;

  var gb=this.gb=data.box.grid, vbx=data.box.view, pj=data.proj;
  var G=data.grid, nx=G.nx, nz=G.nz, hb=b64u8(G.h);
  var dx=(gb[2]-gb[0])/(nx-1), dz=(gb[3]-gb[1])/(nz-1), i, j, k;
  var H=new Float32Array(nx*nz);
  for(i=0;i<H.length;i++){ var u=hb[i]/255; H[i]=u*u*G.hmax; }
  this.relief=G.hmax*EXAG;
  function hAt(x,z){
    var fx=(x-gb[0])/dx, fz=(z-gb[1])/dz;
    if(fx<0||fz<0||fx>nx-1||fz>nz-1) return 0;
    var ix=Math.floor(fx), iz=Math.floor(fz), tx=fx-ix, tz=fz-iz;
    var ix1=Math.min(ix+1,nx-1), iz1=Math.min(iz+1,nz-1);
    var a=H[iz*nx+ix], b=H[iz*nx+ix1], c=H[iz1*nx+ix], e=H[iz1*nx+ix1];
    return (a*(1-tx)+b*tx)*(1-tz)+(c*(1-tx)+e*tx)*tz;
  }
  var yAt=this.yAt=function(x,z){ return BASE+hAt(x,z)*EXAG; };

  this.T=program(gl,VS_T,FS_T,['aP','aN']);
  this.WL=program(gl,VS_W,FS_W,['aP','aT']);
  this.L=program(gl,VS_L,FS_L,['aP','aW']);
  this.S=program(gl,VS_S,FS_S,['aP','aK']);

  /* the surface: the elevation grid as a mesh, cut to Malaysia by the mask in
     the fragment shader, in chunks small enough for 16-bit indices */
  var stp=lite?2:1;
  var cols=Math.floor((nx-1)/stp)+1, rows=Math.floor((nz-1)/stp)+1;
  function hc(ix,iz){ return H[clamp(iz,0,nz-1)*nx+clamp(ix,0,nx-1)]*EXAG; }
  var per=Math.floor(65535/cols);
  this.chunks=[];
  for(var r0=0; r0<rows-1; r0+=per-1){
    var r1=Math.min(rows-1, r0+per-1), nr=r1-r0+1;
    var vb=new Float32Array(cols*nr*6);
    k=0;
    for(var r=r0;r<=r1;r++){
      var iz=r*stp, z=gb[1]+iz*dz;
      for(var c=0;c<cols;c++){
        var ix=c*stp, x=gb[0]+ix*dx;
        var gx=(hc(ix+stp,iz)-hc(ix-stp,iz))/(2*stp*dx);
        var gz=(hc(ix,iz+stp)-hc(ix,iz-stp))/(2*stp*dz);
        var inv=1/Math.sqrt(gx*gx+1+gz*gz);
        vb[k++]=x; vb[k++]=BASE+hc(ix,iz); vb[k++]=z;
        vb[k++]=-gx*inv; vb[k++]=inv; vb[k++]=-gz*inv;
      }
    }
    var ib=new Uint16Array((nr-1)*(cols-1)*6), q=0;
    for(r=0;r<nr-1;r++) for(c=0;c<cols-1;c++){
      var a=r*cols+c, b=a+1, e=a+cols, f=e+1;
      ib[q++]=a; ib[q++]=e; ib[q++]=b; ib[q++]=b; ib[q++]=e; ib[q++]=f;
    }
    this.chunks.push({vb:buffer(gl,vb), ib:buffer(gl,ib,gl.ELEMENT_ARRAY_BUFFER), n:ib.length});
    if(r1===rows-1) break;
  }

  /* the edge of the model: a wall along every outline, from the ground up to the surface */
  var wall=[];
  data.coast.forEach(function(s){
    var a=b64i16(s), n=a.length>>1;
    for(j=0;j<n-1;j++){
      var x0=a[2*j]/10, z0=a[2*j+1]/10, x1=a[2*j+2]/10, z1=a[2*j+3]/10;
      var y0=yAt(x0,z0), y1=yAt(x1,z1);
      var ex=x1-x0, ez=z1-z0, L=Math.sqrt(ex*ex+ez*ez)||1;
      var sh=0.5+0.5*Math.abs((ez/L)*-0.86+(-ex/L)*-0.5);
      wall.push(x0,0,z0,0,sh, x1,0,z1,0,sh, x1,y1,z1,1,sh,
                x0,0,z0,0,sh, x1,y1,z1,1,sh, x0,y0,z0,1,sh);
    }
  });
  this.wall={b:buffer(gl,new Float32Array(wall)), n:wall.length/5};

  /* the drawing on top: outlines, state lines, contours, and the sea around it */
  var lift=lite?2.2:1.0;
  function onTop(extra){ return function(x,z){ return yAt(x,z)+lift+extra; }; }
  function flat(y){ return function(){ return y; }; }
  function add(out,a,yf,w,maxSeg){
    var n=a.length>>1;
    for(var j2=0;j2<n-1;j2++){
      var x0=a[2*j2]/10, z0=a[2*j2+1]/10, x1=a[2*j2+2]/10, z1=a[2*j2+3]/10;
      var L2=Math.sqrt((x1-x0)*(x1-x0)+(z1-z0)*(z1-z0));
      var m=maxSeg?Math.max(1,Math.ceil(L2/maxSeg)):1;
      for(var s=0;s<m;s++){
        var xa=x0+(x1-x0)*s/m, za=z0+(z1-z0)*s/m, xb=x0+(x1-x0)*(s+1)/m, zb=z0+(z1-z0)*(s+1)/m;
        out.push(xa,yf(xa,za),za,w, xb,yf(xb,zb),zb,w);
      }
    }
  }
  var Lg={coast:[],bounds:[],cont:[],rings:[],nb:[],grat:[]};
  data.coast.forEach(function(s){ add(Lg.coast,b64i16(s),onTop(0.2),1,6); });
  data.bounds.forEach(function(s){ add(Lg.bounds,b64i16(s),onTop(0.4),1,2.5); });
  data.contours.forEach(function(o){ add(Lg.cont,b64i16(o.p),onTop(0.4),0.55+0.45*Math.min(1,o.l/2.2),3); });
  data.rings.forEach(function(o){ add(Lg.rings,b64i16(o.p),flat(0.05),o.d<20?1:(o.d<50?0.55:0.3),0); });
  data.nb.forEach(function(s){ add(Lg.nb,b64i16(s),flat(0.05),1,0); });
  var z0g=(pj.lat0-8.8)*pj.kz, z1g=(pj.lat0+1.8)*pj.kz, x0g=(98-pj.lon0)*pj.kx, x1g=(121-pj.lon0)*pj.kx;
  for(var lon=98; lon<=121; lon+=1){
    var gxl=(lon-pj.lon0)*pj.kx, wl=lon%2===0?1:0.45;
    Lg.grat.push(gxl,0,z0g,wl, gxl,0,z1g,wl);
  }
  for(var lat=-1; lat<=8; lat+=1){
    var gzl=(pj.lat0-lat)*pj.kz, wa=lat%2===0?1:0.45;
    Lg.grat.push(x0g,0,gzl,wa, x1g,0,gzl,wa);
  }
  this.lines={};
  for(var key in Lg) this.lines[key]={b:buffer(gl,new Float32Array(Lg[key])), n:Lg[key].length/4};

  /* the deployment points: drawn to show scale, not locations */
  var pa=b64i16(data.pts), np=pa.length/4, pv=new Float32Array(np*5);
  for(j=0;j<np;j++){
    var px0=pa[4*j]/10, pz0=pa[4*j+1]/10;
    pv[5*j]=px0; pv[5*j+1]=yAt(px0,pz0)+lift+0.8; pv[5*j+2]=pz0;
    pv[5*j+3]=pa[4*j+3]/1000; pv[5*j+4]=(j===data.pick)?1:0;
    if(j===data.pick) this.pick=[px0,pv[5*j+1],pz0];
  }
  this.pts={b:buffer(gl,pv), n:np};

  this.tex=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,this.tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,mask);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
}
Map3D.prototype.size=function(w,h){
  var cap=this.lite?1.75:2, dpr=Math.min(W.devicePixelRatio||1,cap);
  var pxl=w*h*dpr*dpr, max=this.lite?2.4e6:4.2e6;
  if(pxl>max) dpr*=Math.sqrt(max/pxl);
  var cw=Math.max(1,Math.round(w*dpr)), ch=Math.max(1,Math.round(h*dpr));
  if(this.canvas.width!==cw||this.canvas.height!==ch){ this.canvas.width=cw; this.canvas.height=ch; }
  this.w=w; this.h=h; this.dpr=dpr;
};
Map3D.prototype.camera=function(k){
  var asp=this.w/this.h, tX=Math.tan(FOVY/2)*asp;
  var D=k.wid/(2*tX), ce=Math.cos(k.el), se=Math.sin(k.el);
  var ex=k.tx+D*ce*Math.sin(k.yaw), ez=k.tz+D*ce*Math.cos(k.yaw), ey=BASE+D*se;
  persp(this.P,FOVY,asp,Math.max(0.5,D*0.02),D*4+6000);
  look(this.V,ex,ey,ez,k.tx,BASE,k.tz);
  mul(this.M,this.P,this.V);
  this.eye[0]=ex; this.eye[1]=ey; this.eye[2]=ez; this.D=D;
};
Map3D.prototype.project=function(x,y,z){
  var m=this.M, cx=m[0]*x+m[4]*y+m[8]*z+m[12], cy=m[1]*x+m[5]*y+m[9]*z+m[13], cw=m[3]*x+m[7]*y+m[11]*z+m[15];
  if(cw<=0.0001) return null;
  return [(cx/cw*0.5+0.5)*this.w, (0.5-cy/cw*0.5)*this.h];
};
var BG=[0.043,0.063,0.024], CREAM=[0.94,0.90,0.79];
Map3D.prototype.draw=function(st){
  var gl=this.gl, cv=this.canvas, gb=this.gb, i, ch, U;
  gl.viewport(0,0,cv.width,cv.height);
  gl.clearColor(BG[0],BG[1],BG[2],1);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  if(st.a<=0.001) return;
  var fog=0.2/this.D, hair=this.dpr>1.4?1.3:1;

  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
  gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);

  U=this.T.u; gl.useProgram(this.T.p);
  gl.uniformMatrix4fv(U.uM,false,this.M);
  gl.uniform4f(U.uBox,gb[0],gb[1],gb[2]-gb[0],gb[3]-gb[1]);
  gl.uniform3fv(U.uEye,this.eye); gl.uniform3fv(U.uBg,BG);
  gl.uniform1f(U.uA,st.a); gl.uniform1f(U.uSt,st.sta); gl.uniform1f(U.uFog,fog);
  gl.uniform1f(U.uBase,BASE); gl.uniform1f(U.uRel,this.relief);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,this.tex); gl.uniform1i(U.uMask,0);
  gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5,3.0);
  for(i=0;i<this.chunks.length;i++){
    ch=this.chunks[i];
    gl.bindBuffer(gl.ARRAY_BUFFER,ch.vb);
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);
    gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ch.ib);
    gl.drawElements(gl.TRIANGLES,ch.n,gl.UNSIGNED_SHORT,0);
  }

  U=this.WL.u; gl.useProgram(this.WL.p);
  gl.uniformMatrix4fv(U.uM,false,this.M); gl.uniform3fv(U.uEye,this.eye); gl.uniform3fv(U.uBg,BG);
  gl.uniform1f(U.uA,st.a); gl.uniform1f(U.uFog,fog);
  gl.bindBuffer(gl.ARRAY_BUFFER,this.wall.b);
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,20,0);
  gl.vertexAttribPointer(1,2,gl.FLOAT,false,20,12);
  gl.drawArrays(gl.TRIANGLES,0,this.wall.n);
  gl.disable(gl.POLYGON_OFFSET_FILL);

  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  U=this.L.u; gl.useProgram(this.L.p);
  gl.uniformMatrix4fv(U.uM,false,this.M); gl.uniform3fv(U.uEye,this.eye); gl.uniform1f(U.uFog,fog*0.6);
  gl.uniform3fv(U.uC,CREAM);
  var order=[['grat',st.gr],['rings',st.rg],['nb',st.nb],['cont',st.ct],['bounds',st.bd],['coast',st.co]];
  for(i=0;i<order.length;i++){
    var g=this.lines[order[i][0]], al=order[i][1]*st.a*hair;
    if(!g.n || al<=0.002) continue;
    gl.uniform1f(U.uA,Math.min(1,al));
    gl.bindBuffer(gl.ARRAY_BUFFER,g.b);
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,16,0);
    gl.vertexAttribPointer(1,1,gl.FLOAT,false,16,12);
    gl.drawArrays(gl.LINES,0,g.n);
  }

  if(st.rv>0 && st.pa>0.002){
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    U=this.S.u; gl.useProgram(this.S.p);
    gl.uniformMatrix4fv(U.uM,false,this.M);
    /* One point per state, so each has to read as a place rather than a grain:
       bigger than the old scatter, with a floor that holds at the wide shot. */
    gl.uniform1f(U.uR,st.rv); gl.uniform1f(U.uS,13.0*this.dpr); gl.uniform1f(U.uH,this.h); gl.uniform1f(U.uMin,10.0*this.dpr);
    gl.uniform1f(U.uA,st.pa*st.a);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.pts.b);
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,20,0);
    gl.vertexAttribPointer(1,2,gl.FLOAT,false,20,12);
    gl.drawArrays(gl.POINTS,0,this.pts.n);
  }
  gl.depthMask(true);
};

/* ------------------------------ 02  the scene ------------------------------ */
(function(){
  var sec=d.getElementById('proof');
  if(!sec) return;
  var stage=sec.querySelector('.pf-stage'), canvas=sec.querySelector('.pf-canvas');
  var sites=sec.querySelector('.pf-sites'), count=sec.querySelector('.pf-count'), statesEl=sec.querySelector('.pf-states');
  var svg=sec.querySelector('.pf-lines');
  var la=svg&&svg.querySelector('.la'), lb=svg&&svg.querySelector('.lb'), ca=svg&&svg.querySelector('.ca'), cb=svg&&svg.querySelector('.cb');
  var pickEl=sec.querySelector('.pf-pick'), site=sec.querySelector('.pf-site');
  var map=null, A=null, scene=null, lastN=-1, apOn=false, wasDrawn=false, lastP=0;
  /* the deployed-sites figure: the counter climbs to it, and the "+" beside the
     number is revealed once it arrives. One constant, so the two cannot drift
     apart the next time the figure changes. It is printed in the markup too
     (.pf-block), which review/sites-check.js checks against this. */
  var SITES=175;
  /* data-lead: the scene opens the page, so the country is already there and rises in once on load.
     data-end="light": a light section follows, so the scene hands over into the page's own ground. */
  var LEAD=sec.hasAttribute('data-lead'), LIGHT=sec.getAttribute('data-end')==='light';
  var intro=(LEAD && !CALM) ? 0 : 1, navOff=false;

  /* camera keys: progress, target, width of ground across the screen (km), elevation, yaw.
     A portrait screen turns the country so its long axis runs up the screen. */
  var KD=[[0,'all',2750,86,0],[0.12,'all',2560,60,-5],[0.40,'all',2440,52,-9],[0.58,'mid',2350,44,11],[0.80,'pick',130,37,21]];
  var KP=[[0,'penN',1180,86,0],[0.12,'penN',1100,62,-6],[0.34,'penS',1040,55,-12],[0.45,'penS',1010,53,-16],[0.60,'mid',1560,40,-74],[0.80,'pick',96,35,-56]];
  function key(a,b,tt,t){
    var ta=A[a[1]], tb=A[b[1]];
    return {tx:lerp(ta[0],tb[0],tt), tz:lerp(ta[1],tb[1],tt),
            wid:Math.exp(lerp(Math.log(a[2]),Math.log(b[2]),t)),
            el:lerp(a[3],b[3],t)*Math.PI/180, yaw:lerp(a[4],b[4],t)*Math.PI/180};
  }
  /* the camera turns to look before it travels: the target settles early, the distance late */
  function cam(p,portrait){
    var K=portrait?KP:KD, i=1;
    if(p<=K[0][0]) return key(K[0],K[0],0,0);
    while(i<K.length && p>K[i][0]) i++;
    if(i>=K.length) return key(K[K.length-1],K[K.length-1],0,0);
    var t=(p-K[i-1][0])/(K[i][0]-K[i-1][0]);
    return key(K[i-1],K[i],ss(t,0,0.62),t*t*(3-2*t));
  }
  function mapState(p){
    var e=LEAD ? 1 : p;
    return {a:intro*ss(e,0,0.09)*(1-ss(p,0.8,0.88)), gr:0.09*ss(e,0.02,0.14), rg:0.24*ss(e,0.03,0.14),
            nb:0.34*ss(e,0.02,0.12), co:0.85*ss(e,0,0.08), ct:0.30*ss(e,0.05,0.18),
            bd:0.14+0.52*ss(p,0.44,0.54), sta:ss(p,0.46,0.56)*(1-0.5*ss(p,0.7,0.8)),
            rv:lerp(-0.04,1.04,ss(p,0.14,0.40)), pa:1-0.85*ss(p,0.76,0.84)};
  }
  function lineTo(ln,cc,from,to){
    if(!ln) return;
    if(!to){ ln.setAttribute('x1',0); ln.setAttribute('y1',0); ln.setAttribute('x2',0); ln.setAttribute('y2',0); cc.setAttribute('r',0); return; }
    ln.setAttribute('x1',from[0].toFixed(1)); ln.setAttribute('y1',from[1].toFixed(1));
    ln.setAttribute('x2',to[0].toFixed(1)); ln.setAttribute('y2',to[1].toFixed(1));
    cc.setAttribute('cx',to[0].toFixed(1)); cc.setAttribute('cy',to[1].toFixed(1)); cc.setAttribute('r',3.5);
  }

  function run(p){
    lastP=p;
    var w=stage.clientWidth, h=stage.clientHeight, portrait=h>w*1.02;
    var ap=ss(p,0.72,0.845);
    set(sec,'--cp',1-ss(p,0.2,0.27));
    set(sec,'--b1',ss(p,0.05,0.11)); set(sec,'--b2',ss(p,0.38,0.43)); set(sec,'--b3',ss(p,0.55,0.61));
    set(sec,'--bo',1-ss(p,0.72,0.8));
    set(sec,'--s1',ss(p,0.28,0.34)*(1-ss(p,0.44,0.49))); set(sec,'--sr',1-ss(p,0.28,0.38));
    set(sec,'--s2',ss(p,0.49,0.56)*(1-ss(p,0.645,0.7)));
    set(sec,'--nt',ss(p,0.2,0.28)*(1-ss(p,0.64,0.7)));
    set(sec,'--pk',ss(p,0.57,0.63)*(1-ss(p,0.79,0.84))); set(sec,'--pks',1+ss(p,0.6,0.8)*1.2);
    set(sec,'--ap',ap); set(sec,'--dv',ss(p,0.855,0.985));
    set(sec,'--sg',ss(p,0.86,0.94)); set(sec,'--pr',ss(p,0.885,0.95));
    set(sec,'--rd',ss(p,0.9,0.95)*(1-ss(p,0.975,1)));
    set(sec,'--p1',ss(p,0.9,0.975)); set(sec,'--p2',ss(p,0.925,1));
    set(sec,'--dk', LIGHT ? ss(p,0.95,0.995) : ss(p,0.955,1));
    /* once the light ground has risen, the bar should treat this as an ordinary light section */
    if(LIGHT){ var off=p>0.975; if(off!==navOff){ sec.setAttribute('data-cine-skip', off ? 99999 : 0); navOff=off; } }
    var on=ap>0.0005;
    if(on!==apOn){ sec.classList.toggle('ap',on); apOn=on; }

    var st=mapState(p);
    var n=Math.round(SITES*clamp(st.rv,0,1));
    if(count && n!==lastN){ count.textContent=n; lastN=n; if(sites) sites.classList.toggle('full',n>=SITES); }

    var pk=null;
    if(map){
      map.size(w,h);
      map.camera(cam(p,portrait));
      if(st.a>0.001 || wasDrawn){ map.draw(st); wasDrawn=st.a>0.001; }
      pk=map.project(map.pick[0],map.pick[1],map.pick[2]);
      var g=portrait ? [w*0.5,h*0.62] : map.project(A.gap[0],BASE,A.gap[1]);
      if(g && sites){
        set(sites,'--x',px(portrait ? g[0] : clamp(g[0],w*0.42,w*0.76)));
        set(sites,'--y',px(portrait ? g[1] : clamp(g[1],h*0.34,h*0.6)));
      }
      var g2=portrait ? [w*0.5,h*0.62] : g;
      if(g2 && statesEl){
        var sx=portrait ? g2[0] : clamp(g2[0],w*0.42,w*0.76), sy=portrait ? g2[1] : clamp(g2[1],h*0.34,h*0.6);
        set(statesEl,'--x',px(sx)); set(statesEl,'--y',px(sy));
        if(ss(p,0.49,0.56)>0 && ss(p,0.645,0.7)<1){
          lineTo(la,ca,[sx,sy+10],map.project(A.pen[0],map.yAt(A.pen[0],A.pen[1]),A.pen[1]));
          lineTo(lb,cb,[sx,sy+10],map.project(A.sar[0],map.yAt(A.sar[0],A.sar[1]),A.sar[1]));
        }
      }
    }
    if(pickEl){ var q0=pk||[w*0.5,h*0.55]; set(pickEl,'--px',px(q0[0])); set(pickEl,'--py',px(q0[1])); }
    if(on && site){
      var q=pk||[w*0.5,h*0.55], mv=ss(p,0.74,0.86);
      var cx=lerp(q[0],w*0.5,mv), cy=lerp(q[1],h*0.5,mv);
      var R=ap*Math.sqrt(Math.pow(Math.max(cx,w-cx),2)+Math.pow(Math.max(cy,h-cy),2))*1.02;
      set(site,'--cx',px(cx)); set(site,'--cy',px(cy)); set(site,'--r',px(R));
    }
  }

  /* reduced motion: one composed frame, no camera travel */
  function still(){
    if(!map) return;
    var w=canvas.clientWidth, h=canvas.clientHeight;
    if(!w||!h) return;
    map.size(w,h);
    /* the whole country in one frame: level across a wide box, turned upright in a tall one */
    var k=h>w*1.02 ? KP[4] : KD[2];
    map.camera(key(k,k,0,0));
    var st=mapState(0.56); st.rv=1.05; st.pa=1; st.sta=1; st.bd=0.6;
    map.draw(st);
  }

  function fail(){ sec.classList.add('nogl'); map=null; }
  var started=false;
  function load(){
    if(started) return; started=true;
    var img=new Image();
    var gotImg=new Promise(function(res,rej){ img.onload=res; img.onerror=rej; });
    img.src='assets/home-map-mask.png';
    Promise.all([fetch('assets/home-map.json?v=2').then(function(r){ if(!r.ok) throw new Error('map'); return r.json(); }), gotImg])
      .then(function(v){
        var data=v[0];
        try{ map=new Map3D(canvas,data,img,!deskQ.matches); }
        catch(e){ fail(); return; }
        var an=data.anchors, gb=data.box.grid;
        /* on a portrait screen the peninsula is framed low under the headline, then high so the count has the lower third */
        A={all:[(gb[0]+gb[2])/2,(gb[1]+gb[3])/2+30], pen:an.pen, sar:an.sar,
           penN:[an.pen[0],an.pen[1]-150], penS:[an.pen[0],an.pen[1]+330],
           mid:[(an.pen[0]+an.sar[0])/2,(an.pen[1]+an.sar[1])/2],
           pick:[map.pick[0],map.pick[2]],
           gap:[(an.pen[0]+an.sar[0])/2, Math.min(an.pen[1],an.sar[1])-170]};
        sec.classList.add('gl');
        if(CALM) still();
        else if(scene){ scene.dirty=true; S.wake(); }
        if(LEAD && !CALM){
          var t0=performance.now();
          (function tick(){
            var u=Math.min(1,(performance.now()-t0)/1400);
            intro=u*u*(3-2*u);
            if(scene){ scene.dirty=true; S.wake(); }
            if(u<1) requestAnimationFrame(tick);
          })();
        }
      })
      .catch(fail);
  }
  canvas.addEventListener('webglcontextlost',function(e){ e.preventDefault(); fail(); });
  new IntersectionObserver(function(es){ if(es[0].isIntersecting) load(); },{rootMargin:'150% 0px 150% 0px'}).observe(sec);

  if(CALM){
    sec.classList.add('calm');
    sec.setAttribute('data-cine-flat','');
    W.addEventListener('resize',still);
  } else {
    scene=S.add(sec,{pin:true, smooth:0.2, run:run});
  }
})();

})();
