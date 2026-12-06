// The 3D robot of the Trợ lý AI corner (AssistantRobot.tsx; 2026-11-30, user: "Tôi muốn dùng model này để tạo 1 nhân vật bên
// góc bên phải với tác dụng là chatbot"): the team's robot_tot_nghiep.glb (public/assistant-robot.glb), drawn by three.js on
// a transparent canvas and playing the model's own animations by mood. Imported only once the page is idle, so three.js
// never weighs on a page's first screen.
import {
  ACESFilmicToneMapping, AnimationMixer, Box3, DirectionalLight, HemisphereLight, LoopOnce, LoopRepeat, PMREMGenerator,
  PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer, type AnimationAction, type Event, type Material, type Mesh,
  type Object3D, type Texture,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** What the robot does: waits, greets, thinks while an answer is written, cheers when it is done; still for reduced motion. */
export type RobotMood = "idle" | "wave" | "thinking" | "celebrate" | "still";
/** The model's clip of each mood (robot_tot_nghiep.glb also has Pointer, Clipboard, Magnifier and Walk in Place). */
export const ROBOT_CLIPS: Readonly<Record<RobotMood, string>> = {
  idle: "Idle", wave: "Wave", thinking: "Thinking", celebrate: "Celebrate", still: "Stand Still",
};
/** Moods played once, after which the robot goes back to its lasting mood (idle or thinking). */
export const isOneShot = (mood: RobotMood) => mood === "wave" || mood === "celebrate";

export type RobotScene = {
  play(mood: RobotMood): void;
  resize(width: number, height: number): void;
  dispose(): void;
};

/** About 30 frames a second: smooth enough for a small corner, half the work of the screen's own rate. */
const FRAME_MS = 1000 / 30;
const FADE_S = 0.35;
/** The robot turns a little towards the page, from the right-hand corner. */
const TURN = -0.32;
const FOV = 26;

export async function createRobotScene(canvas: HTMLCanvasElement, options: { url: string; reducedMotion: boolean }): Promise<RobotScene> {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  const disposables: { dispose(): void }[] = [renderer];
  try {
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    const scene = new Scene();
    const pmrem = new PMREMGenerator(renderer);
    disposables.push(pmrem);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    disposables.push(environment);
    scene.environment = environment;
    scene.add(new HemisphereLight(0xffffff, 0x8a7d75, 1.1));
    const key = new DirectionalLight(0xffffff, 1.9);
    key.position.set(2.5, 4.5, 5);
    scene.add(key);
    const rim = new DirectionalLight(0xffe2c4, 0.7);
    rim.position.set(-3, 3, -4);
    scene.add(rim);

    const gltf = await new GLTFLoader().loadAsync(options.url);
    const robot = gltf.scene;
    robot.rotation.y = TURN;
    scene.add(robot);
    robot.traverse((node: Object3D) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      // A skinned robot moves its arms outside the box of its rest pose: never cut away by the camera's frustum check.
      mesh.frustumCulled = false;
      disposables.push(mesh.geometry);
      for (const material of ([] as Material[]).concat(mesh.material)) {
        disposables.push(material);
        for (const value of Object.values(material)) if ((value as Texture | null)?.isTexture) disposables.push(value as Texture);
      }
    });

    // The whole robot in view with room above the cap and for a raised hand.
    const box = new Box3().setFromObject(robot);
    const center = box.getCenter(new Vector3());
    const height = box.max.y - box.min.y;
    const camera = new PerspectiveCamera(FOV, 1, 0.1, 100);
    const fit = (aspect: number) => {
      camera.aspect = aspect;
      const visible = height * 1.18;
      const width = (box.max.x - box.min.x) * 1.25;
      const distance = Math.max(visible / 2, width / 2 / aspect) / Math.tan((FOV * Math.PI) / 360);
      camera.position.set(center.x, center.y + height * 0.02, center.z + distance);
      camera.lookAt(center.x, center.y, center.z);
      camera.updateProjectionMatrix();
    };

    const mixer = new AnimationMixer(robot);
    const actions = new Map<RobotMood, AnimationAction>();
    for (const mood of Object.keys(ROBOT_CLIPS) as RobotMood[]) {
      const clip = gltf.animations.find((item) => item.name === ROBOT_CLIPS[mood]);
      if (clip) actions.set(mood, mixer.clipAction(clip));
    }
    let lasting: RobotMood = options.reducedMotion ? "still" : "idle";
    let current: { mood: RobotMood; action: AnimationAction } | null = null;
    const show = (mood: RobotMood) => {
      const action = actions.get(mood) ?? actions.get("idle");
      if (!action || current?.action === action) return;
      const once = isOneShot(mood);
      action.reset();
      action.setLoop(once ? LoopOnce : LoopRepeat, Infinity);
      action.clampWhenFinished = once;
      action.enabled = true;
      action.fadeIn(current ? FADE_S : 0).play();
      current?.action.fadeOut(FADE_S);
      current = { mood, action };
    };
    mixer.addEventListener("finished", (event: Event & { action?: AnimationAction }) => {
      if (current && event.action === current.action && isOneShot(current.mood)) show(lasting);
    });

    const render = () => renderer.render(scene, camera);
    let last = 0;
    const loop = (time: number) => {
      if (last && time - last < FRAME_MS) return;
      const delta = last ? Math.min((time - last) / 1000, 0.1) : 0;
      last = time;
      mixer.update(delta);
      render();
    };

    const resize = (width: number, height: number) => {
      if (width < 1 || height < 1) return;
      renderer.setSize(width, height, false);
      fit(width / height);
      if (options.reducedMotion) render();
    };
    resize(canvas.clientWidth || 124, canvas.clientHeight || 156);
    show(lasting);
    if (options.reducedMotion) { mixer.update(0); render(); } else renderer.setAnimationLoop(loop);

    return {
      play(mood) {
        if (options.reducedMotion) return;
        if (isOneShot(mood)) { show(mood); return; }
        lasting = mood;
        // A greeting or a cheer finishes first; then the lasting mood follows (the "finished" event).
        if (!current || !isOneShot(current.mood)) show(mood);
      },
      resize,
      dispose() {
        renderer.setAnimationLoop(null);
        mixer.stopAllAction();
        mixer.uncacheRoot(robot);
        for (const item of disposables) item.dispose();
      },
    };
  } catch (error) {
    renderer.setAnimationLoop(null);
    for (const item of disposables) item.dispose();
    throw error;
  }
}
