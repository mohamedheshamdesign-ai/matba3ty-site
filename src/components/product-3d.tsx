"use client";
import { useEffect, useRef, useState } from "react";
import { trackConversion } from "@/lib/analytics-events";

export type ModelKind = "box" | "bag" | "mug" | "roll-up";

const LABELS: Record<ModelKind, string> = {
  box: "علبة",
  bag: "كيس",
  mug: "مج",
  "roll-up": "رول أب",
};

/** Tap-to-load interactive 3D preview (Three.js, lazy chunk). Static
 * poster until the customer asks; drag to rotate; brand colours only;
 * illustrative shape, not the customer's final design. */
export function Product3D({ kind, poster, productName }: {
  kind: ModelKind;
  poster?: string;
  productName: string;
}) {
  const [open, setOpen] = useState(false);
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || !mountRef.current) return;
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      // three ships without bundled types in this setup; the surface used
      // here is small and exercised by the preview journey check.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const THREE: any = await import("three");
      if (disposed || !mountRef.current) return;
      const mount = mountRef.current;
      const width = mount.clientWidth || 640;
      const height = Math.round(width * 0.75);
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      mount.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
      camera.position.set(3.2, 2.1, 4.6);
      camera.lookAt(0, 0.4, 0);
      scene.add(new THREE.AmbientLight(0xffffff, 0.85));
      const key = new THREE.DirectionalLight(0xffffff, 1.6);
      key.position.set(3, 5, 4);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0xffcd38, 0.35);
      fill.position.set(-4, 2, -3);
      scene.add(fill);

      const navy = new THREE.MeshStandardMaterial({ color: 0x172039, roughness: 0.55 });
      const magenta = new THREE.MeshStandardMaterial({ color: 0xae007d, roughness: 0.5 });
      const gold = new THREE.MeshStandardMaterial({ color: 0xffcd38, roughness: 0.45 });
      const paper = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
      const group = new THREE.Group();

      if (kind === "box") {
        const body = new THREE.Mesh(new THREE.BoxGeometry(2, 1.3, 1.5), paper);
        body.position.y = 0.65;
        const lid = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.22, 1.56), navy);
        lid.position.y = 1.4;
        const band = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.34, 1.52), magenta);
        band.position.y = 0.95;
        const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 40), gold);
        dot.rotation.x = Math.PI / 2;
        dot.position.set(0, 0.55, 0.77);
        group.add(body, lid, band, dot);
      } else if (kind === "bag") {
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2, 0.7), paper);
        body.position.y = 1;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.4, 0.72), magenta);
        stripe.position.y = 0.45;
        const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 40), gold);
        dot.rotation.x = Math.PI / 2;
        dot.position.set(0, 1.25, 0.37);
        const handleGeo = new THREE.TorusGeometry(0.42, 0.045, 12, 32, Math.PI);
        const h1 = new THREE.Mesh(handleGeo, navy);
        h1.position.set(0, 2, 0.22);
        const h2 = h1.clone();
        h2.position.z = -0.22;
        group.add(body, stripe, dot, h1, h2);
      } else if (kind === "mug") {
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.85, 0.78, 1.7, 48, 1, true), paper);
        body.position.y = 0.85;
        const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.06, 48), paper);
        bottom.position.y = 0.03;
        const print = new THREE.Mesh(
          new THREE.CylinderGeometry(0.86, 0.83, 0.8, 48, 1, true, -0.9, 1.8), magenta);
        print.position.y = 0.95;
        const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 40), gold);
        dot.rotation.x = Math.PI / 2;
        dot.position.set(0, 0.95, 0.87);
        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.09, 14, 36, Math.PI), navy);
        handle.rotation.z = -Math.PI / 2;
        handle.position.set(0.95, 0.9, 0);
        group.add(body, bottom, print, dot, handle);
      } else {
        const banner = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.7, 0.04), paper);
        banner.position.y = 1.55;
        const header = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 0.05), navy);
        header.position.y = 2.6;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.3, 0.05), magenta);
        stripe.position.y = 0.55;
        const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 40), gold);
        dot.rotation.x = Math.PI / 2;
        dot.position.set(0, 1.7, 0.04);
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 0.45), navy);
        base.position.y = 0.09;
        group.add(banner, header, stripe, dot, base);
      }
      scene.add(group);

      let dragging = false;
      let lastX = 0;
      let velocity = 0.004;
      const el = renderer.domElement as HTMLCanvasElement;
      el.style.touchAction = "pan-y";
      el.setAttribute("aria-label", `معاينة ثلاثية الأبعاد ل${productName}، اسحب للتدوير`);
      const down = (e: PointerEvent) => { dragging = true; lastX = e.clientX; };
      const move = (e: PointerEvent) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        group.rotation.y += dx * 0.01;
        velocity = dx * 0.0004;
      };
      const up = () => { dragging = false; };
      el.addEventListener("pointerdown", down);
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let raf = 0;
      const tick = () => {
        if (!dragging && !reduced) group.rotation.y += velocity;
        renderer.render(scene, camera);
        raf = requestAnimationFrame(tick);
      };
      tick();
      cleanup = () => {
        cancelAnimationFrame(raf);
        el.removeEventListener("pointerdown", down);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        renderer.dispose();
        el.remove();
      };
    })();
    return () => { disposed = true; cleanup(); };
  }, [open, kind, productName]);

  if (!open) {
    return (
      <div className="product-3d-teaser">
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt="" loading="lazy" />
        ) : null}
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            setOpen(true);
            trackConversion("product_3d_open", { product_name: productName });
          }}
        >
          شوف {LABELS[kind]} 3D ولفّه بإيدك
        </button>
        <p>معاينة توضيحية للشكل ومكان التصميم.</p>
      </div>
    );
  }
  return (
    <figure className="product-3d">
      <div ref={mountRef} className="product-3d-canvas" />
      <figcaption>اسحب للتدوير. معاينة توضيحية، والمنتج النهائي حسب اختياراتك وتصميمك.</figcaption>
    </figure>
  );
}
