import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { makeBadge } from "./badgeModel";

// One WebGL context for the entire collection. Thumbnails use stills of these models.
export function badgeRenderer(canvas) {
    const renderer = new T.WebGLRenderer({ canvas, antialias:true, alpha:true });
    const camera = new T.PerspectiveCamera(30,1,.1,30);
    camera.position.z = 7.46;
    const scene = new T.Scene();
    const studio = new RoomEnvironment();
    const generator = new T.PMREMGenerator(renderer);
    const reflection = generator.fromScene(studio,.025);
    studio.dispose();
    generator.dispose();
    scene.environment = reflection.texture;
    scene.environmentIntensity = .86;
    const light = (color,strength,x,y,z) => {
        const bulb = new T.DirectionalLight(color,strength);
        bulb.position.set(x,y,z);
        scene.add(bulb);
    };
    light(0xfff4df,2.15,-4,6,6);
    light(0x83baff,1.55,4,-2,2);
    light(0xebaeff,3,0,2,-4);
    let model;

    function clear() {
        if (!model) return;
        scene.remove(model);
        const paints = new Set();
        model.traverse(child => {
            if (child.isMesh) {
                child.geometry.dispose();
                paints.add(child.material);
            }
        });
        paints.forEach(paint => paint.dispose());
        model = null;
    }
    return {
        select(code) {
            clear();
            model = makeBadge(code);
            scene.add(model);
        },
        resize(size) {
            renderer.setSize(size,size,false);
        },
        draw(yaw = -.14, pitch = .06) {
            model.rotation.set(pitch,yaw,0,"YXZ");
            renderer.render(scene,camera);
        },
        dispose() {
            clear();
            reflection.dispose();
            renderer.dispose();
        },
    };
}
