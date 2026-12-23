// A repeatable, pixel-aligned landscape at the top of the account page.
function landscape() {
    let seed = 674;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    // Batch the pixel runs by paint to keep the scene under a hundred DOM nodes.
    const layers = new Map();
    function rect(x,y,w,h,fill,opacity=1) {
        const alpha = Math.round(opacity*16)/16;
        const key = fill+alpha;
        if (!layers.has(key)) layers.set(key,{fill,opacity:alpha,d:""});
        layers.get(key).d += `M${Math.floor(x)} ${Math.floor(y)}h${Math.ceil(w)}v${Math.ceil(h)}h-${Math.ceil(w)}Z`;
    }
    for (let i=0;i<140;i++) {
        const x=random()*600, y=random()*48;
        rect(x,y,1,1,"#fff",random());
        if (i%14===0) {
            rect(x-1,y,3,1,"#fcdcff",0.65);
            rect(x,y-1,1,3,"#fcdcff",0.65);
        }
    }
    for (let i=0;i<42;i++) rect(random()*600,28+random()*27,random()*40,random()*1.5,"#ffafdf",0.35);
    for (const [level,color] of [[39,"#885dcc"],[48,"#493e9a"],[54,"#242963"]]) {
        let noise=0;
        for (let x=0;x<600;x++) {
            noise = .94*noise + random()*2-1;
            const y=level+noise+6*Math.sin(x/28+level)+3*Math.sin(x/9)+15*Math.exp(-(((x-426)/53)**2));
            if(y<67) rect(x,y,1,67-Math.floor(y),color);
        }
    }
    for (let i=0;i<330;i++) {
        const y=67+random()*33;
        rect(random()*600,y,random()*20,1,"#8497ff",random()*.6);
        rect(420+(random()-.5)*(y-46)*2,y,random()*10,1,"#ffbade",random()*.68);
    }
    for (const [layer,color] of [[0,"#282260"],[1,"#111537"]]) {
        for(let x=0;x<600;x++){
            const distance=Math.abs(x-425);
            const base=68+layer*13+Math.sin(x/24)*4+Math.sin(x/13)*2-Math.min(15,distance/13);
            if(distance<48+layer*42) continue;
            const edge = Math.max(0,1-(distance-48-layer*42)/45);
            rect(x,base,1,105-base-34*edge,color);
            if(random()>.29) continue;
            const h=(5+random()*16)*(layer+1)*(distance>125?1.45:.7);
            rect(x,base-h,1,h+1,color);
            for(let j=2;j<h;j++) {
                const w=Math.floor(j*.17*(.5+random()*.6));
                rect(x-w,base-h+j,2*w+1,1,color);
            }
        }
    }
    return Array.from(layers, ([key,props])=><path key={key} {...props}/>);
}
const scene = landscape();
export default function Skyline() {
    return <svg viewBox="0 0 600 100" preserveAspectRatio="none" shapeRendering="crispEdges" aria-hidden="true" className="cc-sky">
        <defs>
            <linearGradient id="cc-dusk" x2="0" y2="1">
                {["#292465","#6352c6","#de89cf","#ffcaa8","#5649bb","#202958"].map((color,i)=>
                    <stop key={color} offset={[0,.24,.5,.66,.67,1][i]} stopColor={color}/>)}
            </linearGradient>
            <radialGradient id="cc-halo"><stop stopColor="#ffdda8"/><stop offset="1" stopColor="#ff94ab" stopOpacity="0"/></radialGradient>
        </defs>
        <rect width="600" height="100" fill="url(#cc-dusk)"/>
        <circle cx="425" cy="44" r="53" fill="url(#cc-halo)"/>
        <circle cx="425" cy="44" r="17" fill="#ffefcb"/>
        {scene}
        <g transform="translate(472 49)">
            <path fill="#121635" d="M-4 21h48v3H-4zM0 21V8L9 0h22l9 9v12z"/>
            <path fill="#6051a4" d="M1 10l8-8 8 8v11H1z"/>
            <path fill="#fda6ae" d="M-2 10L9-1h22l2 2H10L1 10z"/>
            <path fill="#ffcb92" d="M5 11h3v5H5zm5 0h3v5h-3zm12 0h4v7h-4zm8 0h2v4h-2zm3 0h2v4h-2z"/>
            <path stroke="#ffc89c" opacity=".5" d="M5 26h8m-6 3h4m10-2h3m4 2h7"/>
        </g>
    </svg>;
}
