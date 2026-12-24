/* Pelagic 07. Original procedural bathymetry, beam scattering and cetacean point returns. */
(()=>{
  "use strict";
  const {sin,cos,PI,pow,exp,sqrt,abs,floor,max,min,hypot}=Math, tau=2*PI;
  const clamp=(x,a=0,b=1)=>max(a,min(x,b));
  const ramp=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)};
  const rand=n=>{let x=Math.imul(n+537,0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return ((x^(x>>>16))>>>0)/4294967296};
  const W=1920,H=1080,teal="#61ffdd",ice="#cefff5",orange="#ff9857";
  function layer(w=W,h=H){
    const s=document.createElement('canvas');s.width=w;s.height=h;return s.getContext("2d");
  }
  function glow(c,x,y,r,color,a=1,sy=1){
    if(a<.001||r<=0)return;
    c.save();c.translate(x,y);c.scale(1,sy);
    const g=c.createRadialGradient(0,0,0,0,0,r);
    g.addColorStop(0,color);g.addColorStop(.3,color+"66");g.addColorStop(1,color+"00");
    c.fillStyle=g;c.globalAlpha=clamp(a);c.fillRect(-r,-r,r*2,r*2);c.restore();
  }
  function line(c,x,y,X,Y,col,a=1,w=1){
    c.strokeStyle=col;c.lineWidth=w;c.globalAlpha=clamp(a);c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();
  }
  function ring(c,x,y,r,col,a=1,w=1,start=0,end=tau,ratio=1){
    if(r<=0)return;
    c.globalAlpha=clamp(a);c.strokeStyle=col;c.lineWidth=w;
    c.beginPath();c.ellipse(x,y,r,r*ratio,0,start,end);c.stroke()
  }
  function cross(c,x,y,r,col,a,w=1){line(c,x-r,y,x+r,y,col,a,w);line(c,x,y-r,x,y+r,col,a,w)}
  function frame(c,x,y,w,h,l,color,a=1){
    for(let i of [-1,1])for(let j of [-1,1]){
      let X=x+w/2*i,Y=y+h/2*j;
      line(c,X,Y,X-i*l,Y,color,a,3);line(c,X,Y,X,Y-j*l,color,a,3)
    }
  }
  function dial(c,x,y,r,count,col,a,l){
    c.save();c.translate(x,y);
    for(let i=0;i<count;i++){
      const major=i%10===0;
      line(c,r,0,r-(major?l:i%5===0?l*.68:l*.3),0,col,a*(major?1:.67),major?2.6:1.4);
      c.rotate(tau/count)
    }
    c.restore()
  }
  function terrain(x,z){
    const q=sin(x*1.9+z*2.6)*.14+sin(x*4.2-z*3.1)*.08+cos(x*11+z*8)*.026;
    const gap=abs(x-.21*sin(z*3)-.22);
    const crest=.67+q+.11*sin(z*2.3+x);
    const ridge=exp(-((gap-1.24+sin(3.1*z)*.21)**2)*1.45);
    return ridge*crest+.085*cos(z*3+x*1.8)+.042*sin(z*8.2-x*4)+.026*sin(x*17+z*19)+.019*sin(z*32-x*11)+.012*cos(x*45+z*76)+.007*sin(z*112+x*63)
  }
  // Perspective sampling. Occlusion is computed back to front, then the light sweeps over the cached returns.
  function relief(){
    const g=layer(),rows=[],dots=[];
    for(let k=0;k<=148;k++){
      const z=k/148, mag=330+630*z*z, arr=[];
      for(let i=0;i<=394;i++){
        const x=i/394*1960-20,u=(x-940)/mag;
        const height=terrain(u,4*z);
        const y=477+790*pow(z,1.88)-mag*.57*height;
        arr.push([x,y,height]);
        if(y<1080&&rand(k*521+i)>.41)dots.push(x,y,rand(k*929+i));
      }
      rows.push(arr)
    }
    for(let k=0;k<rows.length;k++){
      const row=rows[k],a=k/148;
      g.beginPath();for(const [x,y] of row)g.lineTo(x,y);
      g.strokeStyle=k%6?"#36d2bf":"#a0ffdd";g.lineWidth=k%6?1:1.5;g.globalAlpha=.18+a*.45;g.stroke();
      g.lineTo(1960,1300);g.lineTo(-40,1300);g.closePath();g.fillStyle="#021621";g.globalAlpha=.49;g.fill();
      if(k){
        for(let i=0;i<row.length;i+=4){
          const [x,y,h]=row[i],[X,Y]=rows[k-1][i];
          if(Y<y)line(g,x,y,X,Y,"#71ffdf",.05+a*.21,1)
        }
      }
      for(const [x,y,h] of row){
        const light=clamp(.08+h*.89+rand(k*709+x)*.25);
        g.globalAlpha=light*(.32+.65*a);g.fillStyle=h>.56?ice:teal;
        g.fillRect(x,y,1+a,1+a);
      }
    }
    return [g.canvas,dots];
  }
  function ocean(n){
    const c=layer();c.fillStyle="#020d15";c.fillRect(0,0,W,H);
    const x=n===1?1311:1060;
    glow(c,x,370,1200,"#075962",.74,.76);
    glow(c,810,-120,1050,"#128c96",.57,.62);
    c.globalCompositeOperation="lighter";
    for(let i=0;i<52;i++){
      const px=rand(i*78)*1870+140,r=rand(i*72+1);
      c.beginPath();c.moveTo(px,0);c.lineTo(px+6+r*70,0);c.lineTo(px-260+rand(i)*160,760);c.closePath();
      const g=c.createLinearGradient(px,0,px-230,620);g.addColorStop(0,"#249ca6");g.addColorStop(1,"#00101a00");
      c.globalAlpha=r*.085;c.fillStyle=g;c.fill()
    }
    c.globalCompositeOperation="source-over";
    for(let x=95;x<1900;x+=96)for(let y=154;y<960;y+=96)cross(c,x,y,3,ice,.22);
    for(let i=0;i<21000;i++){
      const x=rand(i*23)*W,y=rand(i*7+18)*H,j=rand(i+179);
      c.globalAlpha=(.04+.32*j*j)*(.48+.52*x/W);c.fillStyle=j>.94?ice:teal;c.fillRect(x,y,j*1.6,j*1.6)
    }
    if(n!==2){
      c.save();c.translate(0,n===1?85:200);
      for(let k=0;k<54;k++){
        c.strokeStyle=k%6===0?"#579d9e":"#32c3bd";c.lineWidth=1;c.globalAlpha=.055+.11*k/54;c.beginPath();
        for(let i=0;i<=W;i+=6){
          const z=k/54;
          c.lineTo(i,704+k*6.6-150*terrain(i/396-2.2,1.3*z+3.4)-.04*(i-900))
        }
        c.stroke()
      }
      c.restore()
    }
    for(let i=-1;i<=1;i+=2)for(let k=0;k<92;k++){
      const y=135+k*9;
      if(k%10===0)line(c,960+i*187,y,960+i*870,y,teal,.045);
      line(c,960+i*1860/2,y,960+i*(930-(k%10?6:19)),y,teal,k%10?.23:.68)
    }
    const vignette=c.createRadialGradient(1000,490,345,980,480,1150);
    vignette.addColorStop(0,"#020b1000");vignette.addColorStop(1,"#01080fa3");
    c.globalAlpha=1;c.fillStyle=vignette;c.fillRect(0,0,W,H);
    return c.canvas;
  }
  function plankton(c,t){
    for(let k=0;k<275;k++){
      const z=rand(k*13),x=(rand(k*93)*W+22*t*z+5*sin(t+z*99))%W,y=((rand(k*24)*H-t*20*z)%H+H)%H;
      const r=rand(k+147);
      if(r>.94)glow(c,x,y,4+z*8,teal,.08+.16*z);
      c.globalAlpha=(.2+.6*z)*(.62+.36*sin(t*2+r*88));c.fillStyle=r>.6?ice:teal;c.fillRect(x,y,z*3,z*3)
    }
  }
  function sonarPlate(){
    const g=layer(840,840);g.translate(420,420);
    for(let j=-203;j<204;j++)for(let i=-203;i<204;i++){
      const x=i*2,y=j*2;
      if(x*x+y*y>375*375)continue;
      const z=terrain((x*.84+y*.43)/153,(y*.84-x*.43)/157);
      const h=rand(j*407+i);
      g.globalAlpha=clamp((.23+z*.95)*(.24+.71*h));
      g.fillStyle=z>.68?"#bbffe1":"#35c2a5";
      if(h>.14)g.fillRect(x,y,1.3,1.3)
    }
    return g.canvas;
  }
  function sonar(c,t,p,map){
    const x=1311,y=535,angle=-PI*.55+t*2.27;
    c.save();c.translate(x,y);
    const s=.85+.15*ramp(0,1.3,t);
    c.scale(s,s);
    c.fillStyle="#021720";c.globalAlpha=.88;c.beginPath();c.arc(0,0,406,0,tau);c.fill();
    glow(c,0,0,421,"#126575",.33);
    c.save();
    c.beginPath();c.arc(0,0,375*p,0,tau);c.clip();c.globalAlpha=.92;
    c.drawImage(map,-420,-420);
    const sweep=c.createConicGradient(angle,0,0);
    sweep.addColorStop(0,"#8affdc00");sweep.addColorStop(.72,"#21ffcc00");sweep.addColorStop(.97,"#35dfa53a");sweep.addColorStop(1,"#97ffccad");
    c.fillStyle=sweep;c.fillRect(-415,-415,830,830);
    c.restore();
    for(let j=1;j<=8;j++)ring(c,0,0,j*47,teal,j%2?.19:.42,1.2);
    for(let k=0;k<12;k++){
      const a=k*tau/12;line(c,0,0,373*cos(a),373*sin(a),ice,.17,1.25)
    }
    dial(c,0,0,404,360,ice,.87,23);
    ring(c,0,0,411,teal,.25,3);ring(c,0,0,433,teal,.35);
    for(let j=0;j<4;j++){
      const a=j*PI/2+t*.11;
      ring(c,0,0,426,ice,.67,4,a,a+.22);ring(c,0,0,432,teal,.65,2,a+.25,a+.73)
    }
    c.save();c.rotate(angle);line(c,0,0,375*p,0,"#baffdc",1,3);
    for(let i=0;i<8;i++)line(c,0,0,375*p,-i*3,teal,.085,5);
    glow(c,375*p,0,21,ice,.9);c.restore();
    ring(c,0,0,375*p,teal,.61,1.5);
    for(let j=0;j<3;j++){
      const r=(t*.69+j/3)%1;ring(c,0,0,r*375*p,teal,(1-r)*.67,2.4)
    }
    for(let j=0;j<42;j++){
      const a=j*2.39,rad=68+rand(j*77)*277;
      if(rad>375*p)continue;
      const x=cos(a)*rad,y=sin(a)*rad,m=.11+.84*exp(-((angle-a+tau*20)%tau)*1.1);
      cross(c,x,y,4,ice,m,2);glow(c,x,y,16,teal,m*.69)
    }
    glow(c,0,0,96,teal,.68);glow(c,0,0,24,ice,1);cross(c,0,0,32,ice,1,2);
    if(p>.75){const a=ramp(.75,.99,p),u=162,v=-142;
      glow(c,u,v,49,orange,.59*a);cross(c,u,v,8,orange,a,5);
      frame(c,u,v,54,54,14,orange,a);ring(c,u,v,40+30*((t*1.7)%1),orange,(1-((t*1.7)%1))*a,2)
    }
    c.restore();
  }
  function survey(c,t,p,mesh){
    const [map,dots]=mesh;
    c.globalAlpha=1;c.drawImage(map,0,0);
    const x=1167+42*sin(t*.84), y=469+22*cos(t*.79);
    const u=-300+2530*ramp(0,4.35,t);
    c.globalCompositeOperation="lighter";
    glow(c,u,600,162,"#0a8167",.48,2.85);
    const mist=c.createLinearGradient(0,300,0,1060);
    mist.addColorStop(0,"#08302f00");mist.addColorStop(.5,"#104236");mist.addColorStop(1,"#06353c00");
    c.globalAlpha=.24;c.fillStyle=mist;c.fillRect(0,300,clamp(u,0,W),760);
    for(let k=0;k<dots.length;k+=3){
      const d=abs(dots[k]-u);
      if(d>174)continue;
      c.globalAlpha=clamp((1-d/174)*dots[k+2]);c.fillStyle=ice;c.fillRect(dots[k],dots[k+1],2,2.3)
    }
    c.globalCompositeOperation="source-over";
    for(let j=0;j<4;j++){
      const q=(t*.45+j/4)%1;
      ring(c,x,y,q*900,teal,(1-q)*.53,2,0,tau,.29)
    }
    const dark=c.createLinearGradient(0,686,0,1070);
    dark.addColorStop(0,"#010f1700");dark.addColorStop(.68,"#03141db0");dark.addColorStop(1,"#02111afc");
    c.fillStyle=dark;c.globalAlpha=1;c.fillRect(0,686,W,394);
    glow(c,1500,387,243,"#03141d",.84,.56);
    const hit=ramp(2.2,2.95,t);
    if(hit){
      const dt=t-2.97, beat=ramp(-.24,0,dt)*(1-ramp(0,.32,dt));
      const r=100-49*hit-12*beat;
      if(dt>0&&dt<.58){
        const v=dt/.58;
        ring(c,x,y,22+485*(1-(1-v)**2),orange,(1-v)**2*.87,4,0,tau,.29)
      }
      glow(c,x,y,95,orange,hit*.88);glow(c,x,y,17,"#fffbce",hit);
      ring(c,x,y,16,orange,hit,3);ring(c,x,y,34,orange,hit,1);
      frame(c,x,y,2*r,2*r,20,orange,hit);
      line(c,x+r,y-r,1309,350,orange,hit,1.6);
      for(let j=0;j<3;j++){const v=(t*.88+j/3)%1;ring(c,x,y,v*147,orange,(1-v)*hit,2,0,tau,.4)}
    }
    for(let j=0;j<222;j++){
      const f=j/222,xx=99+j*2.8;
      const v=(sin(f*34+t*1.8)+sin(f*97-t*2.3)*.4+sin(f*147+t)*.24)*(.3+hit*.72*exp(-((f-.56)**2)*95));
      line(c,xx,892,xx,892-66*v,j>101&&j<133&&hit?orange:teal,.85,1.7)
    }
  }
  // Body sections are measured along the spine, from rostrum to tail stock.
  function model(){
    const pts=[];
    const section=[[0,1,1],[.012,39,43],[.04,67,71],[.105,108,104],[.2,138,126],[.30,150,136],[.45,132,121],[.62,97,92],[.76,62,50],[.91,30,21],[1,19,10]];
    function radii(s){
      let k=1;while(s>section[k][0])k++;
      return [1,2].map(j=>{
        const a=section[k-1],b=section[k],l=section[max(0,k-2)],r=section[min(k+1,section.length-1)];
        let t=(s-a[0])/(b[0]-a[0]),m=(b[j]-l[j])/(b[0]-l[0]),n=(r[j]-a[j])/(r[0]-a[0]);
        return a[j]+(b[j]-a[j])*t*t*(3-2*t)+(b[0]-a[0])*t*(1-t)*((1-t)*m-t*n)
      })
    }
    function pt(x,y,z,light,size=1,tag=0) {
      pts.push(x,y,z,light,size,tag,rand(pts.length+9))
    }
    for(let j=0;j<=520;j++){
      const s=j/520,[ry,rz]=radii(s);
      for(let i=0;i<224;i++){
        const a=tau*i/224,bot=sin(a),side=cos(a);
        if(side<-.56 && bot<.5 && i%3)continue;
        const jaw=-.25+.61*smoothstep(0,.189,s)-.23*smoothstep(.19,.26,s);
        const chin=s<.45&&bot>jaw;
        const pleat=chin?.5+.5*cos(51*a-11*s):0;
        const bumps=s<.21&&bot<-.42?max(0,cos(a*21)*cos(253*s))**5:0;
        const grain=rand(j*271+i);
        const factor=.995+.015*grain+.028*bumps+.012*pleat;
        let light=.15+.32*(.5-.5*bot)+.3*pow(abs(bot),9)+.22*grain;
        if(chin)light=.28+.64*pleat;
        if(s<.235&&abs(bot-jaw)<.035)light=.007;
        if((i%8===0||j%8===0))light+=.22;
        pt(1572-1200*s,bot*ry*factor,side*rz*factor,light,1+grain*1.25,chin?1:0);
      }
      if(s<.245){
        const a=-.25+.61*smoothstep(0,.189,s)-.23*smoothstep(.19,.26,s);
        pt(1572-1200*s,(a+.041)*ry,sqrt(1-a*a)*rz*1.02,1.24,2.9,1)
      }
    }
    for(let side of [-1,1]){
      // Curved leading edge and scalloped trailing edge on each fluke.
      for(let j=0;j<142;j++)for(let k=0;k<53;k++){
        const t=j/141,q=k/52;
        const x=427-204*pow(t,1.42)-(112*pow(max(0,sin(PI*(.2+.8*t))),.54)+3*cos(t*87))*q;
        pt(x,6-61*t*t+83*t*side+12*sin(q*PI),side*(4+211*t),.43+.28*(1-q)+.12*sin(32*q)+rand(j*79+k)*.22,1.75,2)
      }
      for(let j=0;j<172;j++)for(let k=0;k<46;k++){
        const t=j/171,q=k/45,rad=(pow(1-t,.54))*(93+63*sin(PI*t));
        const x=1240-316*t-47*t*t-q*rad+10*sin(t*64)*(1-q);
        pt(x,28+t*152+35*sin(t*PI)-q*31,side*(102+226*t+61*sin(t*PI)+12*sin(q*PI)),.31+.23*rand(j*67+k)+.36*(1-q)+.13*cos(q*54),1.73,1)
      }
    }
    for(let j=0;j<85;j++)for(let k=0;k<28;k++){
      const t=j/84,q=k/27;
      pt(845-t*116-q*(114*(1-t)),-89-60*t+32*q+15*sin(PI*t),-2,.45+.45*rand(j*29+k),1.85)
    }
    for(let i=0;i<220;i++){
      const a=i*tau/220;
      pt(1285+14*cos(a),24+6*sin(a),145,.98,2,3)
    }
    return new Float32Array(pts)
  }
  const smoothstep=ramp;
  function whaleScene(c,t,p,cloud,buf,dt){
    // Slow the swim into the last breath. Keep the scan on wall time.
    const breath=ramp(-.85,-.10,dt),tension=breath*(1-ramp(0,.18,dt));
    const wet=t-.46*ramp(-.82,-.09,dt)+.16*ramp(0,.59,dt);
    const reveal=ramp(.04,1.45,t),phase=wet*1.6;
    const cx=972,cy=444;
    for(let k=0;k<6;k++){
      ring(c,cx,cy,148+76*k,teal,.2-k*.018,1.2,0,tau,.78);
    }
    dial(c,cx,cy,437,180,teal,.31,16);
    const sweep=70+1810*ramp(.12,1.56,t);
    glow(c,cx,cy,860,"#077773",.46,.53);
    glow(c,sweep,418,130,"#0dffe0",.35*(1-ramp(1.21,1.55,t)),3);
    if(tension>0){
      c.fillStyle="#000c16";c.globalAlpha=.63*tension;c.fillRect(0,0,W,H);
      for(let k=0;k<3;k++){
        const v=ramp(-.81+.11*k,-.09+.035*k,dt);
        ring(c,cx,cy,560-501*v+13*k,teal,(.42-.08*k)*tension,1.8,0,tau,.78);
      }
    }
    const roll=.32+.13*sin(wet*.94),cs=cos(roll),sn=sin(roll);
    const shift=35*sin(.65*wet-1.58),lift=19*cos(wet*.79)-14;
    // Clear the previous projected bounds. Only upload rows occupied now.
    const data=buf.image.data, depth=buf.depth;
    data.fill(0,buf.top*W*4,buf.bottom*W*4);
    depth.fill(-5000,buf.top*W,buf.bottom*W);
    let top=H,bottom=0;
    const wave=.17*sin(phase*.58);
    const centers=[],bends=[];
    for(let i=0;i<W;i++){
      const s=clamp((1572-i)/1200);
      bends.push(76*s*s*sin(phase-s*4.25));
      centers.push(319+s*155+22*sin(s*PI*1.7)-19*s**8);
    }
    let eyeX=0,eyeY=0;
    for(let i=0;i<cloud.length;i+=7){
      const X=cloud[i],Y=cloud[i+1],Z=cloud[i+2],tag=cloud[i+5],q=cloud[i+6];
      const x0=X|0;
      const fin=tag===1?max(0,abs(Z)-140)*wave:0;
      const y=centers[x0]+bends[x0]+Y*cs+Z*sn+fin;
      const z=Z*cs-Y*sn;
      const lens=3100/(3100-z);
      const x=960+(X-960)*lens+shift+Z*.13, v=440+(y-440)*lens+lift;
      const f=clamp((sweep-x+60)/109);
      if(tag===3){eyeX=x-15;eyeY=v;continue}
      if(f<q*.91&&q>.028*reveal)continue;
      const a=cloud[i+3]*(.42+.58*clamp(.53+z/238))*(.7+.4*q)+.45*max(0,1-abs(sweep-x)/114);
      const ix=(f===1?x:x+(1-f)*(q-.5)*107)|0,iy=(f===1?v:v+(1-f)*46*sin(q*571+phase))|0;
      if(ix<1||iy<1||iy>=H-4||ix>=W-4)continue;
      const size=cloud[i+4]>1.8?2:1;
      if(iy<top)top=iy;
      if(iy+size>bottom)bottom=iy+size;
      for(let yy=0;yy<size;yy++)for(let xx=0;xx<size;xx++){
        const n=(iy+yy)*W+ix+xx;
        if(z<depth[n])continue;
        depth[n]=z;
        const u=n*4;
        data[u]=(tag===1?164:50)*a+max(0,a-.8)*230;
        data[u+1]=251*a;data[u+2]=225*a+13;
        data[u+3]=clamp((a+.29)*240,55,255)
      }
    }
    buf.top=max(0,top-2);buf.bottom=min(H,bottom+2);
    const y0=buf.top,rows=buf.bottom-y0;
    if(rows>0){
      buf.ctx.putImageData(buf.image,0,0,0,y0,W,rows);
      c.globalAlpha=1;c.drawImage(buf.ctx.canvas,0,y0,W,rows,0,y0,W,rows);
      c.save();c.globalCompositeOperation="lighter";c.filter="blur(7px)";
      // Boost the existing bloom during the impulse, avoiding multiple full-resolution copies.
      c.globalAlpha=.28+(dt>0&&dt<.11?.38*(1-dt/.11)**2:0);
      c.drawImage(buf.ctx.canvas,0,y0,W,rows,0,y0,W,rows);c.restore()
    }
    if(reveal>.77){
      c.globalAlpha=.86;c.fillStyle="#001d27";c.beginPath();c.ellipse(eyeX,eyeY,12,6,-.06,0,tau);c.fill();
      ring(c,eyeX,eyeY,12,ice,.87,1.6,0,tau,.48);glow(c,eyeX+3,eyeY-1,6,ice,.9);
      for(let i=0;i<125;i++){
        const a=rand(14*i),k=rand(7*i+92);
        const rise=((98*k+t*4)%270);
        const x=1290+shift-410*a,y=235-rise+26*sin(t*.6+a*42);
        c.globalAlpha=(.14+.6*k)*(t<6?1:ramp(0,24,rise));c.fillStyle=teal;c.fillRect(x,y,k*2,k*2)
      }
    }
    const lock=ramp(-.88,.2,dt);
    const release=1-(1-clamp(dt/.13))**3;
    const squeeze=breath*(1-release);
    const w=1690-lock*164-472*squeeze,h=750-lock*160-220*squeeze;
    if(t<1.55)line(c,sweep,175,sweep,786,teal,.5*ramp(1.55,1.17,t),2);
    frame(c,cx,cy,w,h,46,orange,.3+lock*.7);
    for(let i of [-1,1]){
      cross(c,cx+i*w/2,cy,15,orange,.83,2);
      for(let k=0;k<19;k++)line(c,cx+i*w/2-68+k*7.5,cy+86,cx+i*w/2-68+k*7.5,cy+86-12*rand(k+2),teal,.43)
    }
    if(dt>=-.51&&dt<.60){
      const gather=ramp(-.51,-.055,dt);
      const pulse=dt<0?.58*gather:exp(-dt*15);
      glow(c,cx,cy,dt<0?52:148,ice,pulse);
      glow(c,cx,cy,dt<0?276:865,ice,pulse,.045);
      if(dt>=0){
        const q=dt/.60,rad=56+966*(1-(1-q)**2.6);
        glow(c,cx,cy,710,"#62fbe2",.49*pulse,.49);
        ring(c,cx,cy,rad,ice,.9*(1-q)**2,6-5*q,0,tau,.78);
        ring(c,cx,cy,rad*.86,teal,.74*(1-q)**3,2,0,tau,.78);
        for(let j=0;j<88;j++){
          const a=rand(j)*tau,d=rad*(.67+.45*rand(j+47)),e=d+(.18*rand(j+269)+.01)*rad;
          line(c,cx+d*cos(a),cy+d*.78*sin(a),cx+e*cos(a),cy+e*.78*sin(a),ice,.59*(1-q)**4,1.6)
        }
      }
    }
  }
  function attach(el,i){
    const c=el.querySelector("canvas").getContext("2d",{alpha:false}), base=ocean(i);
    const map=i===1?sonarPlate():i===2?relief():model();
    const buf=i===3?{ctx:layer(),image:c.createImageData(W,H),depth:new Float32Array(W*H),top:0,bottom:H}:null;
    // Let the M preview retime the response ring together with the camera.
    const field=el.querySelector(".field");
    let source,response,contact=1.85,last="";
    function render(t,p){
      const key=field.dataset.dadShake+"|"+el.dataset.dadProgress;
      // Saved HTML from earlier releases loads this script before the motion runtime.
      if(i===3&&source!==key&&window.DadCues){
        source=key;
        response=null;contact=1.85;
        try{
          const raw=DadCues.decode("dadShake",field.dataset.dadShake||"{}");
          const cue=DadCues.shake(raw);
          if(raw.at!=null&&el.hasAttribute("data-dad-progress")){
            const event=DadLinks.timing(DadCues.decode("dadProgress",el.dataset.dadProgress),raw);
            if(event)contact=event.hit;
          }else if(DadCues.hitFraction(cue))contact=cue.delay+DadCues.hitTime(cue);
          if(cue.timing&&DadCues.hitFraction(cue))response=cue;
        }catch{ /* Invalid authoring values are reported by verify_deck. */ }
        last="";
      }
      if(last===t+"/"+p)return;
      last=t+"/"+p;c.save();c.globalAlpha=1;c.drawImage(base,0,0);
      if(i===1)sonar(c,t,p,map);
      if(i===2)survey(c,t,p,map);
      if(i===3){
        let dt=t-contact;
        // Only the lock and impact response follow the camera. Scanning stays on wall time.
        if(response){
          const h=DadCues.hitFraction(response),d=response.duration;
          const phase=h+dt/d;
          dt+=(DadCues.sourceAt(response,phase)-phase)*d;
        }
        whaleScene(c,t,p,map,buf,dt);
      }
      plankton(c,t);c.restore()
    }
    let end=0, reading=1;
    el.addEventListener("dad:progress", ({detail}) => {
      end=detail.time;
      reading=detail.value/100;
      render(end,reading);
    });
    // Keep the readout fixed. Only the rotating beam, returns and swimming
    // motion carry on, easing from the arrival speed into a quieter cadence.
    holdScene(el, seconds => {
      const pace=[0,.46,.53,.66][i];
      const drift=pace*seconds+(1-pace)*.84*(1-exp(-seconds/.84));
      render(end+drift,reading);
    });
    render([0,4.56,5.1,5.4][i],1)
  }
  document.querySelectorAll("deck-stage .slide").forEach((el,j)=>attach(el,j+1))
})();
