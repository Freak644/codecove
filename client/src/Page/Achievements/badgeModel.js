import * as T from "three";
import { designs } from "./catalog.js";

// Seven rows per glyph. The title is raised geometry on the enamel banner.
const glyphs = {
    A:[14,17,17,31,17,17,17], B:[30,17,17,30,17,17,30], C:[15,16,16,16,16,16,15],
    D:[30,17,17,17,17,17,30], E:[31,16,16,30,16,16,31], F:[31,16,16,30,16,16,16],
    G:[15,16,16,23,17,17,14], H:[17,17,17,31,17,17,17], I:[31,4,4,4,4,4,31],
    K:[17,18,20,24,20,18,17], L:[16,16,16,16,16,16,31], M:[17,27,21,21,17,17,17],
    N:[17,25,25,21,19,19,17], O:[14,17,17,17,17,17,14], P:[30,17,17,30,16,16,16],
    R:[30,17,17,30,20,18,17], S:[15,16,16,14,1,1,30], T:[31,4,4,4,4,4,4],
    U:[17,17,17,17,17,17,14], W:[17,17,17,21,21,27,17], Y:[17,17,10,4,4,4,4],
};

function lettering(title) {
    const size = Math.min(.038, 2.49 / (6 * title.length - 1));
    const shapes = [];
    [...title.toUpperCase()].forEach((letter, i) => {
        glyphs[letter]?.forEach((bits, row) => {
            for (let col = 0; col < 5; col++) {
                if (!(bits & (16 >> col))) continue;
                const x = size * (6 * i + col - 3 * title.length + .5);
                const y = size * (2.5 - row);
                const shape = new T.Shape();
                shape.moveTo(x,y);
                while (col < 4 && (bits & (8 >> col))) col++;
                const end = size * (6 * i + col - 3 * title.length + 1.5);
                shape.lineTo(end,y); shape.lineTo(end,y+size); shape.lineTo(x,y+size);
                shapes.push(shape);
            }
        });
    });
    return new T.ExtrudeGeometry(shapes, { depth:.028, bevelEnabled:false });
}

const gold = "#ffb534", white = "#effbff", ink = "#111327";
const points = (n, outer, inner = outer) => Array.from({ length: n * 2 }, (_, i) => {
    const r = i % 2 ? inner : outer;
    return [r*Math.sin(i*Math.PI/n),r*Math.cos(i*Math.PI/n)];
});

export function makeBadge(code) {
    const { name, accent, enamel } = designs[code];
    const badge = new T.Group();
    const rim = ["Heroic_heart","knowledgeMonke","risingStar"].includes(code) ? gold : "#a6c5ee";
    const paints = new Map();
    function mesh(parent, geometry, color, x,y,z, metal = .28) {
        const key = color + metal;
        if (!paints.has(key)) paints.set(key, new T.MeshStandardMaterial({
            color, metalness:metal, roughness:metal > .5 ? .25 : .34,
            emissive:color, emissiveIntensity:color === accent ? .27 : .035,
        }));
        const obj = new T.Mesh(geometry, paints.get(key));
        obj.position.set(x,y,z);
        parent.add(obj);
        return obj;
    }
    function plate(parent, vertices, color, z, depth, bevel=.025, metal=.3) {
        const shape = new T.Shape(vertices.map(v => new T.Vector2(...v)));
        return mesh(parent, new T.ExtrudeGeometry(shape, {
            depth, bevelSize:bevel, bevelThickness:bevel, bevelSegments:3,
        }), color, 0,0,z,metal);
    }
    function gem(parent, color, x,y,z, w,h=w,d=w, metal=.18) {
        const obj = mesh(parent, new T.SphereGeometry(1,32,20), color,x,y,z,metal);
        obj.scale.set(w,h,d);
        return obj;
    }
    function ring(parent, color, x,y,z, radius, width) {
        return mesh(parent, new T.TorusGeometry(radius,width,10,60),color,x,y,z,.7);
    }
    function spark(x,y,r,color=white) {
        const star = plate(badge,points(4,r,r*.31),color,.23,.035,.009);
        star.position.set(x,y,.23);
    }

    // Cut metal frame, inset medallion, and a finished reverse.
    plate(badge,points(5,1.62),rim,-.23,.25,.07,.84);
    plate(badge,points(5,1.51),ink,.025,.06,.04);
    plate(badge,points(5,1.44),enamel,.08,.07,.032,.62);
    ring(badge,rim,0,0,.164,1.2,.044);
    ring(badge,accent,0,0,.165,1.108,.015);
    ring(badge,rim,0,0,-.29,1.19,.041);
    plate(badge,points(5,1.08),ink,-.33,.04,.02);
    plate(badge,points(5,.75,.39),rim,-.402,.075,.018,.78);
    plate(badge,points(5,.5,.25),enamel,-.432,.03,.02);
    for (let i=0;i<10;i++) {
        const a=i*Math.PI/5;
        gem(badge,accent,1.37*Math.sin(a),1.37*Math.cos(a),.174,.052,.052,.035);
    }
    for (const side of [-1,1]) {
        spark(side*1.09,.55,.088);
        spark(side*1.28,-.14,.074,accent);
        spark(side*.7,.97,.06,accent);
    }
    const icon = new T.Group();
    icon.position.set(0,.165,.26);
    badge.add(icon);

    if (code === "bugSlayer") {
        for (const s of [-1,1]) {
            const sword = new T.Group();
            sword.rotation.z = s*.82;
            icon.add(sword);
            plate(sword,[[-.112,-.81],[-.112,1.01],[0,1.27],[.112,1.01],[.112,-.81]],white,0,.065,.014,.63);
            plate(sword,[[0,-.8],[0,1.19],[.1,.99],[.1,-.8]],"#6a98c4",.07,.01,.004);
            gem(sword,gold,0,-.71,.05,.32,.073,.1,.7);
            gem(sword,ink,0,-.91,.04,.084,.22,.08);
            gem(sword,gold,0,-1.08,.04,.094);
            for (let j=-1;j<=1;j++) gem(icon,ink,s*.48,j*.26,.25,.25,.068,.07).rotation.z=j*s*.43;
            gem(icon,ink,s*.23,.59,.29,.036,.22,.04).rotation.z=-s*.49;
            gem(icon,accent,s*.33,.78,.29,.068);
        }
        gem(icon,ink,0,.29,.32,.417,.355,.26);
        gem(icon,ink,0,-.19,.32,.53,.56,.3);
        for (const s of [-1,1]) {
            gem(icon,accent,s*.245,-.22,.48,.216,.433,.193,.5);
            gem(icon,"#fcff8d",s*.154,.34,.57,.104,.051,.045).rotation.z=s*.33;
            for (let i=0;i<2;i++) gem(icon,ink,s*.256,-.08-i*.24,.66,.052);
        }
    } else if (code === "knowledgeMonke") {
        const fur="#79371b", face="#ffbb70";
        for(const s of [-1,1]) {
            gem(icon,fur,.72*s,.03,.15,.324);
            gem(icon,face,.76*s,.03,.38,.185,.19,.09);
        }
        gem(icon,fur,0,.09,.24,.805,.78,.48);
        gem(icon,fur,.03,.8,.33,.135,.28,.125).rotation.z=-.8;
        for(const s of [-1,1]) gem(icon,face,.28*s,.11,.587,.399,.455,.167);
        gem(icon,face,0,-.287,.606,.58,.368,.23);
        for(const s of [-1,1]) {
            gem(icon,ink,s*.314,.14,.765,.286,.243,.05);
            ring(icon,gold,s*.314,.14,.805,.259,.037).scale.y=.87;
            gem(icon,white,s*.314-.05,.2,.821,.079,.036,.014).rotation.z=.7;
            gem(icon,fur,s*.068,-.217,.84,.031,.055,.025);
        }
        gem(icon,gold,0,.16,.8,.09,.028,.03);
        mesh(icon,new T.TorusGeometry(.197,.025,10,32,2.35),ink,0,-.264,.821).rotation.z=3.54;
    } else if (code === "Heroic_heart") {
        for(const s of [-1,1]) {
            for(let i=0;i<3;i++) {
                const y=.19-i*.19, reach=1.63-i*.18;
                const wing=[[.36,y-.4],[1.02-i*.11,y-.24],[reach-.08,y+.15],[reach,y+.42],[.48,y+.17]];
                plate(icon,wing.map(([x,h])=>[x*s,h]),gold,.07+i*.05,.07,.04,.72);
                plate(icon,wing.map(([x,h])=>[x*s*.934,h-.015]),white,.15+i*.05,.04,.021,.38);
            }
        }
        const heart=[[0,-.74],[-.68,-.04],[-.68,.32],[-.49,.52],[-.22,.52],[0,.33],[.22,.52],[.49,.52],[.68,.32],[.68,-.04]];
        plate(icon,heart,gold,.32,.14,.076,.76);
        plate(icon,heart,"#ee0e46",.49,.095,.045,.46);
        const colors=["#fd3262","#f9093d","#ff7293","#ff315a","#ee0139","#d60b47","#fa3054","#ff134d","#c80031","#ed0034"];
        heart.forEach(([x,y],i)=>{
            const [a,b]=heart[(i+1)%heart.length];
            const geo=new T.BufferGeometry();
            geo.setAttribute("position",new T.Float32BufferAttribute([x,y,.61,0,.03,.895,a,b,.61],3));
            geo.computeVertexNormals();
            mesh(icon,geo,colors[i],0,0,0,.32).material.side=T.DoubleSide;
        });
        plate(icon,[[-.34,.61],[-.43,.94],[-.19,.8],[0,1.078],[.19,.8],[.43,.94],[.34,.61]],gold,.34,.13,.025,.72);
        gem(icon,"#ee1646",0,.762,.506,.082);
    } else if (code === "firstLaunch") {
        icon.rotation.z=-.52;
        plate(icon,[[-.18,-.46],[-.6,-.77],[-.55,-.25],[0,.22],[.55,-.25],[.6,-.77],[.18,-.46]],"#ff412a",.08,.14,.04);
        gem(icon,gold,0,-.788,.25,.158,.363,.164);
        gem(icon,"#fffba3",0,-.746,.36,.09,.25,.1);
        gem(icon,ink,0,-.48,.23,.293,.125,.258);
        const profile = [[.24,-.45],[.338,-.05],[.33,.32],[.252,.612],[.132,.83],[0,.991]];
        const hull = profile.map(v=>new T.Vector2(...v));
        mesh(icon,new T.LatheGeometry(hull,48),white,0,0,.23,.42);
        mesh(icon,new T.LatheGeometry(hull.slice(3),48),"#ff3927",0,0,.23).scale.set(1.02,1.014,1.02);
        ring(icon,gold,0,.134,.537,.182,.039);
        gem(icon,"#168aff",0,.134,.534,.17,.17,.121,.6);
        gem(icon,white,-.05,.196,.634,.041);
    } else if (code === "openBook") {
        for(const s of [-1,1]) {
            const page=[ [0,-.625],[.88,-.47],[.88,.486],[.3,.4],[0,.26] ];
            plate(icon,page.map(([x,y])=>[x*s*1.06,y-.104]),gold,.065,.07,.039,.62);
            plate(icon,page.map(([x,y])=>[x*s,y-.055]),"#8c7ae5",.14,.078);
            plate(icon,page.map(([x,y])=>[x*s*.932,y]),white,.221,.096);
            for(let i=0;i<3;i++) {
                gem(icon,"#6355c2",s*.42,.113-i*.18,.338,.265,.028,.023).rotation.z=s*.18;
            }
        }
        plate(icon,[[.47,.44],[.47,-.035],[.58,.067],[.69,.01],[.69,.472]],"#f33179",.344,.045,.008);
        plate(icon,points(4,.32,.118),gold,.21,.09,.021,.62).position.y=.663;
    } else if (code === "risingStar") {
        const star=plate(icon,points(5,.97,.51),gold,.11,.183,.084,.65);
        star.rotation.z=-.1;
        plate(star,points(5,.771,.396),"#ffeb63",.252,.055,.042);
        plate(star,points(5,.462,.233),"#ff8b00",.354,.036,.015,.5);
        plate(star,points(5,.335,.148),white,.419,.025,.018);
        const orbit=ring(icon,white,0,0,.224,1.18,.046);
        orbit.rotation.set(1.26,0,.09,"ZXY");
        orbit.rotation.z=.44;
        gem(icon,white,.948,.227,.888,.095);
    }

    const banner=[[-1.52,-.725],[-1.37,-.985],[-1.47,-1.21],[-.86,-1.21],[-.74,-1.28],[.74,-1.28],[.86,-1.21],[1.47,-1.21],[1.37,-.985],[1.52,-.725]];
    plate(badge,banner, rim,.53,.113,.032,.75);
    plate(badge,banner.map(([x,y])=>[x*.955,(y+1)*.833-1]),"#0b1029",.664,.038,.012);
    mesh(badge,lettering(name),white,0,-.97,.718,.12);
    return badge;
}
