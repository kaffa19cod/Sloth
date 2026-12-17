// Monta de una vez la `Muestra` de cada objeto que recogió `scripts/recoger.mjs` y dice cuánto dibuja y cuánto mide, para
// saber cuáles son un objeto de verdad: uno que falla, sale vacío o es solo un brillo no va a la biblioteca.
// `modelos.py recoger` lo copia al proyecto de prueba como src/modelos/_medir.tsx, con _muestras.ts; `scripts/medir.mjs`
// saca un cuadro y lee de la consola la línea «MEDIDAS {…}».
import { ThreeCanvas } from "@remotion/three";
import React, { useLayoutEffect, useRef, useState } from "react";
import { Composition, continueRender, delayRender, registerRoot } from "remotion";
import * as THREE from "three";
import { MUESTRAS } from "./_muestras";

class Aparte extends React.Component<{ children: React.ReactNode }, { mal: boolean }> {
  state = { mal: false };
  static getDerivedStateFromError = () => ({ mal: true });
  render() {
    return this.state.mal ? null : this.props.children;
  }
}

const seVe = (o: THREE.Object3D, raiz: THREE.Object3D) => {
  for (let p: THREE.Object3D | null = o; p && p !== raiz; p = p.parent) if (!p.visible) return false;
  return true;
};

const Medir: React.FC = () => {
  const grupos = useRef<Record<string, THREE.Group | null>>({});
  const [pausa] = useState(() => delayRender("medir"));
  useLayoutEffect(() => {
    // Con setTimeout: cada objeto termina de ponerse (sus propios useLayoutEffect) antes de medirlo.
    const espera = setTimeout(() => {
      const medidas = Object.fromEntries(
        Object.entries(grupos.current).map(([id, g]) => {
          if (!g) return [id, null];
          g.updateMatrixWorld(true);
          const caja = new THREE.Box3();
          let mallas = 0;
          let luces = 0;
          g.traverse((o) => {
            if ((o as THREE.Light).isLight || (o as THREE.Camera).isCamera) luces++;
            const m = o as THREE.Mesh;
            if (!m.isMesh || !seVe(m, g)) return;
            const n = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1;
            const c = new THREE.Box3().setFromObject(m);
            if (!n || c.isEmpty()) return;
            mallas++;
            caja.union(c);
          });
          const t = caja.isEmpty() ? [0, 0, 0] : caja.getSize(new THREE.Vector3()).toArray();
          return [id, { mallas, luces, tam: t.map((x) => Number(x.toFixed(3))) }];
        }),
      );
      console.log(`MEDIDAS ${JSON.stringify(medidas)}`);
      continueRender(pausa);
    }, 1500);
    return () => clearTimeout(espera);
  }, [pausa]);
  return (
    <ThreeCanvas width={64} height={64}>
      {Object.entries(MUESTRAS).map(([id, Muestra]) => (
        <Aparte key={id}>
          <group ref={(g) => { if (g) grupos.current[id] = g; }}>
            <Muestra />
          </group>
        </Aparte>
      ))}
    </ThreeCanvas>
  );
};

registerRoot(() => <Composition id="medir" component={Medir} width={64} height={64} fps={30} durationInFrames={60} />);
