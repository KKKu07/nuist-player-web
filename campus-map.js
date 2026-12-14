(() => {
    "use strict";
    const canvas=document.getElementById("map-canvas"), context=canvas.getContext("2d");
    const view=document.getElementById("map-viewport");
    const colors={
        minimal:["#e9eee2","#d5e2ce","#fffbee","#f6f4e9","#adb9a8","#718b77","#175746","#325547"],
        weather:["#122934","#21404d","#3c6267","#305057","#476879","#80a2a4","#78f5d0","#bdd9db"],
        journal:["#f4e9c6","#d5d9ad","#fff2d6","#eae2ba","#cb9776","#a87563","#b1412b","#694b36"]
    };
    let data, paths={}, center=[0,0], zoom=1, touched=false, scheduled=0;
    const pointers=new Map();
    let pinch,click;
    const project=p=>screen(p[0],p[1],...dimensions(),fit()*zoom);
    function dimensions() { return [canvas.clientWidth,canvas.clientHeight]; }
    function localPoint(x,y) {
        const rect=canvas.getBoundingClientRect();
        return [(x-rect.left)*canvas.clientWidth/rect.width,(y-rect.top)*canvas.clientHeight/rect.height];
    }
    function fit() {
        const [w,h]=dimensions(), [a,b,c,d]=data.bounds;
        return Math.min(w/(c-a),h/(d-b));
    }
    function screen(x,z,w,h,m) { return [w/2+(x-center[0])*m,h/2-(z-center[1])*m]; }
    function world(x,y,w,h,m) { return [center[0]+(x-w/2)/m,center[1]-(y-h/2)/m]; }
    function refresh() {
        if(!scheduled && !document.getElementById("map").hidden)
            scheduled=requestAnimationFrame(draw);
    }
    function home(follow=false) {
        if(!data) return;
        const [a,b,c,d]=data.bounds, position=window.campusState?.position;
        center=follow && position ? [position[0],position[2]] : [(a+c)/2,(b+d)/2];
        zoom=follow?2.65:1;
        refresh();
    }
    function changeZoom(factor,x,y) {
        if(!data) return;
        const [w,h]=dimensions(), old=fit()*zoom;
        const target=world(x??w/2,y??h/2,w,h,old);
        zoom=Math.max(.75,Math.min(14,zoom*factor));
        const moved=world(x??w/2,y??h/2,w,h,fit()*zoom);
        center=[center[0]+target[0]-moved[0],center[1]+target[1]-moved[1]];
        refresh();
    }
    view.addEventListener("wheel",event=>{
        if(!data) return;
        event.preventDefault();
        changeZoom(Math.exp(-event.deltaY*.0017),...localPoint(event.clientX,event.clientY));
    },{passive:false});
    canvas.onpointerdown=event=>{
        if(!data) return;
        canvas.setPointerCapture(event.pointerId);
        pointers.set(event.pointerId,localPoint(event.clientX,event.clientY));
        pinch=null;
        click=pointers.size===1?{x:event.clientX,y:event.clientY}:null;
    };
    canvas.onpointermove=event=>{
        if(click&&Math.hypot(click.x-event.clientX,click.y-event.clientY)>5)click=null;
        const previous=pointers.get(event.pointerId);
        if(!previous) return;
        const point=localPoint(event.clientX,event.clientY);
        pointers.set(event.pointerId,point);
        if(pointers.size===1 && !click) {
            const step=fit()*zoom;
            center=[center[0]-(point[0]-previous[0])/step,center[1]+(point[1]-previous[1])/step];
        }
        if(pointers.size===2) {
            const [a,b]=pointers.values();
            const gap=Math.hypot(a[0]-b[0],a[1]-b[1]);
            if(pinch && gap>1) changeZoom(gap/pinch,(a[0]+b[0])/2,(a[1]+b[1])/2);
            pinch=gap;
        }
        refresh();
    };
    canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=event=>{
        if(event.type==="pointerup"&&click&&pointers.size===1){
            const xy=localPoint(event.clientX,event.clientY);
            window.CampusAtlas?.pick(xy,world(...xy,...dimensions(),fit()*zoom),project);
        }
        pointers.delete(event.pointerId);pinch=click=null;
    };
    document.getElementById("zoom-in").onclick=()=>changeZoom(1.45);
    document.getElementById("zoom-out").onclick=()=>changeZoom(1/1.45);
    document.getElementById("center-map").onclick=()=>home(true);
    new ResizeObserver(refresh).observe(view);
    function makePath(polygons) {
        const path=new Path2D();
        for(const polygon of polygons) for(const ring of polygon) {
            path.moveTo(ring[0][0],-ring[0][1]);
            for(const [x,z] of ring.slice(1)) path.lineTo(x,-z);
            path.closePath();
        }
        return path;
    }
    function draw() {
        scheduled=0;
        if(!data || document.getElementById("map").hidden) return;
        const [w,h]=dimensions(), pixels=Math.min(2,devicePixelRatio||1), m=fit()*zoom;
        if(!w || !h || !m) return;
        if(canvas.width!==Math.round(w*pixels) || canvas.height!==Math.round(h*pixels)) {
            canvas.width=Math.round(w*pixels);canvas.height=Math.round(h*pixels);
        }
        const skin=document.body.dataset.skin, [paper,grid,road,walk,building,outline,accent,ink]=colors[skin];
        context.setTransform(pixels,0,0,pixels,0,0);
        context.fillStyle=paper; context.fillRect(0,0,w,h);
        context.strokeStyle=grid; context.lineWidth=1; context.beginPath();
        const step=(zoom<3?100:50)*m, [ox,oy]=screen(0,0,w,h,m);
        for(let x=((ox%step)+step)%step;x<w;x+=step) { context.moveTo(x,0);context.lineTo(x,h); }
        for(let y=((oy%step)+step)%step;y<h;y+=step) { context.moveTo(0,y);context.lineTo(w,y); }
        context.stroke();
        context.save(); context.translate(ox,oy);context.scale(m,m);context.lineJoin="round";
        if(paths.water) {
            context.fillStyle={minimal:"#a5cacc",journal:"#9fbfbd",weather:"#27667a"}[skin];
            context.fill(paths.water,"nonzero");
        }
        context.fillStyle=road;context.fill(paths.road,"nonzero");
        context.fillStyle=walk;context.fill(paths.walk,"nonzero");
        context.fillStyle=building;context.fill(paths.building,"nonzero");
        context.strokeStyle=outline;context.lineWidth=(skin==="journal"?1.1:.54)/m;
        if(zoom>=1.1 || skin==="journal") context.stroke(paths.building);
        context.restore();
        window.CampusAtlas?.draw(context,project,zoom,paper,ink,accent);
        const used=[];
        const fontScale = parseFloat(getComputedStyle(document.body).fontSize)/16;
        function label(name,pin,major=false) {
            const [x,y]=screen(...pin,w,h,m);
            if(x<8 || x>w-20 || y<10 || y>h-20 || used.some(p=>Math.abs(p[0]-x)<86&&Math.abs(p[1]-y)<22)) return;
            used.push([x,y]);
            context.font=`${major?700:500} ${(major?14:11)*fontScale}px ${skin==="journal"?"Songti SC,serif":"system-ui,sans-serif"}`;
            context.textAlign="center";context.textBaseline="bottom";
            context.strokeStyle=paper;context.lineWidth=3.5;context.strokeText(name,x,y-5);
            context.fillStyle=major?accent:ink;context.fillText(name,x,y-5);
            if(major) {context.beginPath();context.arc(x,y,2.7,0,Math.PI*2);context.fill();}
        }
        if(!window.CampusAtlas||zoom>2.2)data.landmarks.forEach(([name,pin])=>label(name,pin,true));
        if (zoom>4) data.paths.slice(zoom>2.4?0:-2).forEach(([name,pin])=>label(name,pin));
        const state=window.campusState, heading=window.campusDetails?.yaw||0;
        if(state?.position) {
            const [east,,north]=state.position;
            const [x,y]=screen(east,north,w,h,m);
            context.save();context.translate(x,y);context.rotate(heading*Math.PI/180);
            context.beginPath();context.moveTo(0,-12);context.lineTo(7,8);context.lineTo(0,5);context.lineTo(-7,8);context.closePath();
            context.strokeStyle=paper;context.lineWidth=3;context.stroke();context.fillStyle=accent;context.fill();
            context.restore();
            document.getElementById("map-coordinates").textContent=`NT54 · E ${east.toFixed(2)} m · N ${north.toFixed(2)} m · ${heading.toFixed(0)}°`;
        }
        const scale=[10,20,50,100,200,400].find(n=>n*m>=65)||400;
        const originX=w-86-scale*m, originY=h-22;
        context.beginPath();
        context.moveTo(originX,originY-5);context.lineTo(originX,originY);context.lineTo(originX+scale*m,originY);
        context.lineTo(originX+scale*m,originY-5);context.strokeStyle=ink;context.lineWidth=1.5;context.stroke();
        document.getElementById("map-scale").textContent=`${scale} m`;
    }
    window.CampusMap={
        refresh,home,get data(){return data;},
        focus(p,k=3){center=p.slice(0,2);zoom=k;refresh();},
        open() {
            window.CampusAtlas?.update();
            if(!touched) { touched=true; home(); }
            refresh();
        }
    };
    fetch("campus-map.json").then(response=>{
        if(!response.ok) throw new Error("map HTTP "+response.status);
        return response.json();
    }).then(document=>{
        data=document;
        window.CampusAtlas?.load(data);
        paths=Object.fromEntries(Object.entries(data.layers).map(([key,polygons])=>[key,makePath(polygons)]));
        home();
    }).catch(()=>document.getElementById("map-coordinates").textContent="校园地图载入失败");
})();
