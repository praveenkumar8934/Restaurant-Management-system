"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, OrbitControls, Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { QrCode, Sparkles as SparklesIcon, Smartphone } from "lucide-react";

export type ScenePreset = "table" | "qr" | "evening";

interface DiningHero3DProps {
  preset: ScenePreset;
  onSelectPreset?: (preset: ScenePreset) => void;
}

/** Custom beveled rounded slab geometry for glass & titanium monoliths. */
function createRoundedSlabGeometry(
  width: number,
  height: number,
  depth: number,
  radius: number
): THREE.ExtrudeGeometry {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw * 0.45, hh * 0.45);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.center();
  return geo;
}

/** Crisp Mobile Live Menu CanvasTexture. */
function createPhoneUiTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const bg = ctx.createLinearGradient(0, 0, 0, 1024);
    bg.addColorStop(0, "#15110E");
    bg.addColorStop(1, "#090807");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 1024);

    const glow = ctx.createRadialGradient(256, 120, 20, 256, 120, 290);
    glow.addColorStop(0, "rgba(245, 158, 11, 0.28)");
    glow.addColorStop(1, "rgba(245, 158, 11, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 512, 420);

    // Dynamic island
    ctx.fillStyle = "#040404";
    ctx.beginPath();
    ctx.roundRect(186, 28, 140, 32, 16);
    ctx.fill();

    ctx.fillStyle = "rgba(16, 185, 129, 0.18)";
    ctx.beginPath();
    ctx.roundRect(36, 92, 190, 38, 19);
    ctx.fill();
    ctx.fillStyle = "#34D399";
    ctx.beginPath();
    ctx.arc(58, 111, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = "700 18px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("TABLE 07 • LIVE", 74, 117);

    ctx.fillStyle = "#FAF7F2";
    ctx.font = "800 34px system-ui, -apple-system, sans-serif";
    ctx.fillText("Smart Dining", 36, 178);
    ctx.fillStyle = "#A8A29E";
    ctx.font = "500 18px system-ui, -apple-system, sans-serif";
    ctx.fillText("Touchless Table Ordering", 36, 210);

    const cards = [
      { title: "Signature Tasting", sub: "Customizable • Spice & Add-ons", tag: "LIVE", color: "#22C55E", y: 270 },
      { title: "Kitchen Telemetry", sub: "Order synced to KDS screen", tag: "PREP", color: "#F59E0B", y: 422 },
      { title: "Server Request", sub: "Water • Cutlery • Check", tag: "1-TAP", color: "#FB923C", y: 574 },
    ];

    cards.forEach((c) => {
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      ctx.beginPath();
      ctx.roundRect(36, c.y, 440, 126, 24);
      ctx.fill();
      ctx.strokeStyle = "rgba(253, 230, 138, 0.16)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "rgba(245, 158, 11, 0.14)";
      ctx.beginPath();
      ctx.roundRect(56, c.y + 25, 76, 76, 18);
      ctx.fill();
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(94, c.y + 63, 15, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = "left";
      ctx.fillStyle = "#FAFAF9";
      ctx.font = "700 22px system-ui, -apple-system, sans-serif";
      ctx.fillText(c.title, 152, c.y + 56);
      ctx.fillStyle = "#A8A29E";
      ctx.font = "500 17px system-ui, -apple-system, sans-serif";
      ctx.fillText(c.sub, 152, c.y + 86);

      ctx.fillStyle = "rgba(255,255,255,0.1)";
      ctx.beginPath();
      ctx.roundRect(376, c.y + 22, 80, 32, 16);
      ctx.fill();
      ctx.fillStyle = "#FDE68A";
      ctx.font = "700 14px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(c.tag, 416, c.y + 43);
    });

    const btn = ctx.createLinearGradient(36, 780, 476, 880);
    btn.addColorStop(0, "#FDE68A");
    btn.addColorStop(1, "#F59E0B");
    ctx.fillStyle = btn;
    ctx.beginPath();
    ctx.roundRect(36, 774, 440, 102, 28);
    ctx.fill();
    ctx.fillStyle = "#14110F";
    ctx.textAlign = "center";
    ctx.font = "800 24px system-ui, -apple-system, sans-serif";
    ctx.fillText("SHARED BILL • UPI / CARD", 256, 822);
    ctx.font = "600 17px system-ui, -apple-system, sans-serif";
    ctx.fillText("Instant GST Digital Invoice", 256, 852);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Backlit Frosted Glass QR Prism Texture. */
function createPrismQrTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 640;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#0F0C0A";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "rgba(253, 230, 138, 0.45)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(22, 22, canvas.width - 44, canvas.height - 44, 30);
    ctx.stroke();

    ctx.fillStyle = "#FDE68A";
    ctx.font = "700 20px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("QR NODE • TABLE 07", canvas.width / 2, 74);

    const qrSize = 290;
    const qrX = (canvas.width - qrSize) / 2;
    const qrY = 110;

    ctx.fillStyle = "#FAF7F2";
    ctx.beginPath();
    ctx.roundRect(qrX - 18, qrY - 18, qrSize + 36, qrSize + 36, 26);
    ctx.fill();

    const grid = 21;
    const cell = qrSize / grid;

    const drawFinder = (gx: number, gy: number) => {
      ctx.fillStyle = "#14100E";
      ctx.beginPath();
      ctx.roundRect(qrX + gx * cell, qrY + gy * cell, 7 * cell, 7 * cell, 8);
      ctx.fill();
      ctx.fillStyle = "#FAF7F2";
      ctx.beginPath();
      ctx.roundRect(qrX + (gx + 1) * cell, qrY + (gy + 1) * cell, 5 * cell, 5 * cell, 6);
      ctx.fill();
      ctx.fillStyle = "#EA580C";
      ctx.beginPath();
      ctx.roundRect(qrX + (gx + 2) * cell, qrY + (gy + 2) * cell, 3 * cell, 3 * cell, 4);
      ctx.fill();
    };

    for (let r = 0; r < grid; r++) {
      for (let c = 0; c < grid; c++) {
        const inFinder =
          (r < 8 && c < 8) || (r < 8 && c >= grid - 8) || (r >= grid - 8 && c < 8);
        if (inFinder) continue;

        const hash = (r * 31 + c * 17 + (r ^ c) * 13) % 11;
        if (hash < 5 || (r === 6 && c % 2 === 0) || (c === 6 && r % 2 === 0)) {
          ctx.fillStyle = "#181412";
          ctx.beginPath();
          ctx.roundRect(qrX + c * cell + 1, qrY + r * cell + 1, cell - 2, cell - 2, 2.5);
          ctx.fill();
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(grid - 7, 0);
    drawFinder(0, grid - 7);

    ctx.fillStyle = "#EA580C";
    ctx.beginPath();
    ctx.roundRect(qrX + 8.7 * cell, qrY + 8.7 * cell, 3.6 * cell, 3.6 * cell, 6);
    ctx.fill();

    ctx.fillStyle = "#FAFAF9";
    ctx.font = "800 28px system-ui, -apple-system, sans-serif";
    ctx.fillText("SCAN TO ORDER", canvas.width / 2, 504);

    ctx.fillStyle = "#A8A29E";
    ctx.font = "600 18px system-ui, -apple-system, sans-serif";
    ctx.fillText("Signed Token • Zero App", canvas.width / 2, 542);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Floating Holographic KDS & Floor Telemetry Glass Panel Texture. */
function createKdsHudTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 480;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#0E0C0A";
    ctx.fillRect(0, 0, 640, 480);

    ctx.strokeStyle = "rgba(251, 146, 60, 0.45)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(16, 16, 608, 448, 28);
    ctx.stroke();

    // Header
    ctx.fillStyle = "#FDBA74";
    ctx.font = "700 20px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("LIVE KDS • WEBSOCKET PIPELINE", 44, 66);

    ctx.fillStyle = "#34D399";
    ctx.beginPath();
    ctx.arc(576, 58, 9, 0, Math.PI * 2);
    ctx.fill();

    // Status pipeline stages
    const stages = [
      { label: "PLACED", pct: "Synced", color: "#FDE68A", y: 112, w: 460 },
      { label: "PREPARING", pct: "Kitchen Fire", color: "#FB923C", y: 204, w: 380 },
      { label: "READY / GST", pct: "UPI Verified", color: "#34D399", y: 296, w: 510 },
    ];

    stages.forEach((s) => {
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      ctx.beginPath();
      ctx.roundRect(44, s.y, 552, 72, 18);
      ctx.fill();

      ctx.fillStyle = "#FAFAF9";
      ctx.font = "700 20px system-ui, -apple-system, sans-serif";
      ctx.fillText(s.label, 66, s.y + 34);

      ctx.fillStyle = "#A8A29E";
      ctx.font = "600 16px system-ui, -apple-system, sans-serif";
      ctx.fillText(s.pct, 460, s.y + 34);

      // Animated-look progress bar
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      ctx.beginPath();
      ctx.roundRect(66, s.y + 46, 504, 10, 5);
      ctx.fill();
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.roundRect(66, s.y + 46, s.w * 0.82, 10, 5);
      ctx.fill();
    });

    ctx.fillStyle = "#A8A29E";
    ctx.font = "600 17px system-ui, -apple-system, sans-serif";
    ctx.fillText("Real-Time Floor • Waiter Alerts • Revenue Sync", 44, 424);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Custom GLSL Shader Floor: Animated Radial Holographic Ripple & Architectural Grid. */
function SpatialShaderFloor({ boost }: { boost: boolean }) {
  const materialRef = useRef<THREE.ShaderMaterial>(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBoost: { value: 0 },
    }),
    []
  );

  useFrame(({ clock }, delta) => {
    if (materialRef.current) {
      materialRef.current.uniforms.uTime.value = clock.getElapsedTime();
      materialRef.current.uniforms.uBoost.value = THREE.MathUtils.lerp(
        materialRef.current.uniforms.uBoost.value,
        boost ? 1.0 : 0.35,
        Math.min(delta, 0.05) * 3
      );
    }
  });

  return (
    <mesh position={[0, -0.96, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <circleGeometry args={[3.4, 64]} />
      <shaderMaterial
        ref={materialRef}
        transparent
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={`
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={`
          uniform float uTime;
          uniform float uBoost;
          varying vec2 vUv;

          void main() {
            vec2 centered = (vUv - 0.5) * 2.0;
            float dist = length(centered);
            if (dist > 1.0) discard;

            // Radial ripple wave
            float ripple = sin(dist * 18.0 - uTime * 2.2) * 0.5 + 0.5;
            float ringMask = smoothstep(0.92, 0.99, ripple) * (1.0 - dist);

            // Subtle architectural grid lines (WebGL1 & WebGL2 compatible)
            vec2 gridUv = centered * 8.0;
            vec2 g = abs(fract(gridUv - 0.5) - 0.5);
            float line = 1.0 - smoothstep(0.0, 0.045, min(g.x, g.y));
            float gridFade = line * 0.24 * (1.0 - smoothstep(0.2, 0.98, dist));

            // Center glowing aura
            float coreGlow = exp(-dist * 3.4) * (0.45 + 0.35 * uBoost);

            vec3 amber = vec3(0.96, 0.62, 0.05);
            vec3 gold = vec3(0.99, 0.88, 0.54);
            vec3 color = mix(amber, gold, ringMask + coreGlow);

            float alpha = (ringMask * 0.32 + gridFade + coreGlow * 0.45) * smoothstep(1.0, 0.55, dist);
            gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.85));
          }
        `}
      />
    </mesh>
  );
}

/** Glowing 3D Bezier fiber-optic conduit + animated data pulse orb traveling along it. */
function DataConduit({
  points,
  active,
  speed = 0.55,
  color = "#F59E0B",
}: {
  points: [number, number, number][];
  active: boolean;
  speed?: number;
  color?: string;
}) {
  const pulseRef = useRef<THREE.Mesh>(null);

  const { curve, tubeGeo } = useMemo(() => {
    const vectors = points.map((p) => new THREE.Vector3(...p));
    const c = new THREE.CatmullRomCurve3(vectors);
    const geo = new THREE.TubeGeometry(c, 36, active ? 0.012 : 0.008, 8, false);
    return { curve: c, tubeGeo: geo };
  }, [points, active]);

  useEffect(() => {
    return () => {
      tubeGeo.dispose();
    };
  }, [tubeGeo]);

  useFrame(({ clock }) => {
    if (!pulseRef.current) return;
    const t = (clock.getElapsedTime() * speed) % 1;
    const pos = curve.getPointAt(t);
    pulseRef.current.position.copy(pos);
  });

  return (
    <group>
      <mesh geometry={tubeGeo}>
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={active ? 1.8 : 0.65}
          transparent
          opacity={active ? 0.85 : 0.35}
        />
      </mesh>
      <mesh ref={pulseRef}>
        <sphereGeometry args={[active ? 0.036 : 0.024, 12, 12]} />
        <meshStandardMaterial color="#FEF3C7" emissive={color} emissiveIntensity={3} />
      </mesh>
    </group>
  );
}

/** Instanced floating data crystal particles. */
function KineticParticles({
  count = 44,
  boost = false,
}: {
  count?: number;
  boost?: boolean;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const particles = useMemo(() => {
    return Array.from({ length: count }, (_, idx) => {
      const angle = (idx / count) * Math.PI * 2 + (idx % 5) * 0.4;
      const radius = 0.9 + ((idx * 19) % 100) / 55;
      const yOffset = ((idx * 31) % 100) / 45;
      const speed = 0.25 + ((idx * 13) % 10) * 0.03;
      const scale = 0.011 + ((idx * 7) % 5) * 0.004;
      return { angle, radius, yOffset, speed, scale };
    });
  }, [count]);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const t = clock.getElapsedTime();

    particles.forEach((p, i) => {
      const y = -0.65 + ((p.yOffset + t * p.speed * 0.42) % 2.4);
      const orbit = p.angle + t * 0.14;
      dummy.position.set(Math.cos(orbit) * p.radius, y, Math.sin(orbit) * p.radius);
      dummy.rotation.set(t * 0.8 + i, t * 0.5, 0);
      dummy.scale.setScalar(p.scale * (boost ? 1.35 : 1));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
      <octahedronGeometry args={[1, 0]} />
      <meshStandardMaterial
        color="#FDE68A"
        emissive="#F59E0B"
        emissiveIntensity={boost ? 2.6 : 1.7}
        roughness={0.2}
      />
    </instancedMesh>
  );
}

/** Main Interactive Spatial Hospitality Core & 3 Clickable Orbiting Modules. */
function AdvancedSpatialCore({
  preset,
  onSelectPreset,
}: {
  preset: ScenePreset;
  onSelectPreset?: (preset: ScenePreset) => void;
}) {
  const rigRef = useRef<THREE.Group>(null);
  const gimbalOuterRef = useRef<THREE.Mesh>(null);
  const gimbalInnerRef = useRef<THREE.Mesh>(null);
  const crystalCoreRef = useRef<THREE.Mesh>(null);
  const phoneRef = useRef<THREE.Group>(null);
  const qrRef = useRef<THREE.Group>(null);
  const kdsRef = useRef<THREE.Group>(null);

  const phoneTexture = useMemo(() => createPhoneUiTexture(), []);
  const qrTexture = useMemo(() => createPrismQrTexture(), []);
  const kdsTexture = useMemo(() => createKdsHudTexture(), []);

  const phoneBodyGeo = useMemo(() => createRoundedSlabGeometry(0.84, 1.66, 0.055, 0.1), []);
  const prismGlassGeo = useMemo(() => createRoundedSlabGeometry(0.76, 0.94, 0.14, 0.07), []);
  const kdsGlassGeo = useMemo(() => createRoundedSlabGeometry(1.04, 0.78, 0.045, 0.07), []);

  useEffect(() => {
    return () => {
      phoneTexture.dispose();
      qrTexture.dispose();
      kdsTexture.dispose();
      phoneBodyGeo.dispose();
      prismGlassGeo.dispose();
      kdsGlassGeo.dispose();
    };
  }, [phoneTexture, qrTexture, kdsTexture, phoneBodyGeo, prismGlassGeo, kdsGlassGeo]);

  useFrame(({ clock, pointer }, delta) => {
    const t = clock.getElapsedTime();
    const dt = Math.min(delta, 0.05);

    // Smooth pointer parallax + preset camera focus rotation
    if (rigRef.current) {
      const baseRotY =
        preset === "table" ? 0.35 : preset === "qr" ? -0.62 : 0.95;
      const targetRotY = baseRotY + pointer.x * 0.22;
      const targetRotX = -pointer.y * 0.1;

      rigRef.current.rotation.y = THREE.MathUtils.lerp(
        rigRef.current.rotation.y,
        targetRotY,
        dt * 2.6
      );
      rigRef.current.rotation.x = THREE.MathUtils.lerp(
        rigRef.current.rotation.x,
        targetRotX,
        dt * 2.6
      );
    }

    // Counter-rotating gyroscopic brass gimbals + levitating core crystal
    if (gimbalOuterRef.current) {
      gimbalOuterRef.current.rotation.z = t * 0.45;
      gimbalOuterRef.current.rotation.x = Math.PI / 3 + Math.sin(t * 0.6) * 0.25;
    }
    if (gimbalInnerRef.current) {
      gimbalInnerRef.current.rotation.y = -t * 0.65;
      gimbalInnerRef.current.rotation.x = Math.cos(t * 0.55) * 0.4;
    }
    if (crystalCoreRef.current) {
      crystalCoreRef.current.rotation.y = t * 0.7;
      crystalCoreRef.current.rotation.z = Math.sin(t * 0.9) * 0.2;
      const pulse = 1 + Math.sin(t * 2.4) * 0.06;
      crystalCoreRef.current.scale.setScalar(pulse);
    }

    // Highlight active module scale smoothly
    if (phoneRef.current) {
      const s = THREE.MathUtils.lerp(phoneRef.current.scale.x, preset === "table" ? 1.12 : 0.92, dt * 3.5);
      phoneRef.current.scale.setScalar(s);
    }
    if (qrRef.current) {
      const s = THREE.MathUtils.lerp(qrRef.current.scale.x, preset === "qr" ? 1.16 : 0.92, dt * 3.5);
      qrRef.current.scale.setScalar(s);
    }
    if (kdsRef.current) {
      const s = THREE.MathUtils.lerp(kdsRef.current.scale.x, preset === "evening" ? 1.16 : 0.92, dt * 3.5);
      kdsRef.current.scale.setScalar(s);
    }
  });

  const setCursor = (pointerOn: boolean) => {
    document.body.style.cursor = pointerOn ? "pointer" : "auto";
  };

  return (
    <group ref={rigRef} position={[0, -0.08, 0]}>
      {/* GLSL Animated Spatial Floor */}
      <SpatialShaderFloor boost={preset === "evening"} />

      {/* Central Levitating Gyroscopic Core */}
      <group position={[0, 0.1, 0]}>
        <mesh ref={crystalCoreRef}>
          <icosahedronGeometry args={[0.26, 0]} />
          <meshStandardMaterial
            color="#FDE68A"
            emissive="#F59E0B"
            emissiveIntensity={2.1}
            wireframe
          />
        </mesh>
        <mesh>
          <octahedronGeometry args={[0.16, 0]} />
          <meshStandardMaterial
            color="#FB923C"
            emissive="#EA580C"
            emissiveIntensity={2.4}
            roughness={0.15}
            metalness={0.8}
          />
        </mesh>
        <mesh ref={gimbalOuterRef}>
          <torusGeometry args={[0.48, 0.014, 12, 64]} />
          <meshStandardMaterial color="#D4A359" roughness={0.2} metalness={0.92} />
        </mesh>
        <mesh ref={gimbalInnerRef}>
          <torusGeometry args={[0.37, 0.01, 12, 56]} />
          <meshStandardMaterial
            color="#FDE68A"
            emissive="#F59E0B"
            emissiveIntensity={0.85}
            roughness={0.2}
            metalness={0.85}
          />
        </mesh>
        <pointLight color="#F59E0B" intensity={2.6} distance={5} decay={2} />
      </group>

      {/* Fiber-Optic Data Conduits linking Core ↔ Modules */}
      <DataConduit
        points={[
          [0, 0.1, 0],
          [-0.45, -0.1, 0.35],
          [-0.95, 0.2, 0.45],
        ]}
        active={preset === "table"}
        speed={0.55}
        color="#FDE68A"
      />
      <DataConduit
        points={[
          [0, 0.1, 0],
          [0.45, -0.15, 0.4],
          [0.95, -0.05, 0.55],
        ]}
        active={preset === "qr"}
        speed={0.62}
        color="#FB923C"
      />
      <DataConduit
        points={[
          [0, 0.1, 0],
          [-0.15, 0.35, -0.45],
          [-0.18, 0.42, -0.95],
        ]}
        active={preset === "evening"}
        speed={0.48}
        color="#34D399"
      />

      {/* Module 1 (Clickable): Smart Mobile Menu Device */}
      <Float speed={1.9} rotationIntensity={0.1} floatIntensity={0.14}>
        <group
          ref={phoneRef}
          position={[-0.98, 0.22, 0.45]}
          rotation={[-0.08, 0.38, 0.03]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectPreset?.("table");
          }}
          onPointerOver={() => setCursor(true)}
          onPointerOut={() => setCursor(false)}
        >
          <mesh geometry={phoneBodyGeo}>
            <meshStandardMaterial color="#27221E" roughness={0.22} metalness={0.88} />
          </mesh>
          <mesh position={[0, 0, -0.002]} scale={[1.01, 1.005, 0.7]} geometry={phoneBodyGeo}>
            <meshStandardMaterial color="#D4A359" roughness={0.2} metalness={0.92} />
          </mesh>
          <mesh position={[0, 0, 0.039]}>
            <planeGeometry args={[0.76, 1.56]} />
            <meshStandardMaterial
              map={phoneTexture}
              roughness={0.15}
              emissive="#FFFFFF"
              emissiveMap={phoneTexture}
              emissiveIntensity={preset === "table" ? 0.65 : 0.32}
            />
          </mesh>
        </group>
      </Float>

      {/* Module 2 (Clickable): Frosted Glass QR Prism Node */}
      <Float speed={1.7} rotationIntensity={0.08} floatIntensity={0.12}>
        <group
          ref={qrRef}
          position={[0.98, -0.05, 0.52]}
          rotation={[-0.1, -0.45, -0.02]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectPreset?.("qr");
          }}
          onPointerOver={() => setCursor(true)}
          onPointerOut={() => setCursor(false)}
        >
          <mesh position={[0, -0.49, 0]}>
            <cylinderGeometry args={[0.38, 0.44, 0.08, 32]} />
            <meshStandardMaterial color="#1C1815" roughness={0.25} metalness={0.85} />
          </mesh>
          <mesh position={[0, -0.44, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.34, 0.012, 10, 40]} />
            <meshStandardMaterial
              color="#FDE68A"
              emissive="#F97316"
              emissiveIntensity={preset === "qr" ? 2.8 : 1.2}
            />
          </mesh>
          <mesh geometry={prismGlassGeo}>
            <meshPhysicalMaterial
              color="#F5F5F4"
              roughness={0.1}
              metalness={0.1}
              clearcoat={1}
              clearcoatRoughness={0.08}
              transparent
              opacity={0.24}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 0, 0.01]}>
            <planeGeometry args={[0.66, 0.84]} />
            <meshStandardMaterial
              map={qrTexture}
              roughness={0.22}
              emissive="#FFF7ED"
              emissiveMap={qrTexture}
              emissiveIntensity={preset === "qr" ? 0.72 : 0.35}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      </Float>

      {/* Module 3 (Clickable): Holographic KDS & Real-Time Pipeline HUD */}
      <Float speed={1.5} rotationIntensity={0.07} floatIntensity={0.12}>
        <group
          ref={kdsRef}
          position={[-0.18, 0.42, -0.98]}
          rotation={[0.06, 0.14, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectPreset?.("evening");
          }}
          onPointerOver={() => setCursor(true)}
          onPointerOut={() => setCursor(false)}
        >
          <mesh geometry={kdsGlassGeo}>
            <meshPhysicalMaterial
              color="#F5F5F4"
              roughness={0.12}
              metalness={0.15}
              clearcoat={1}
              transparent
              opacity={0.28}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 0, 0.032]}>
            <planeGeometry args={[0.96, 0.7]} />
            <meshStandardMaterial
              map={kdsTexture}
              roughness={0.2}
              emissive="#FFF7ED"
              emissiveMap={kdsTexture}
              emissiveIntensity={preset === "evening" ? 0.75 : 0.38}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      </Float>

      <KineticParticles count={44} boost={preset === "evening"} />
      <Sparkles
        count={28}
        scale={[4.2, 2.4, 4.2]}
        position={[0, 0.2, 0]}
        size={1.6}
        speed={0.4}
        color="#FDE68A"
      />
    </group>
  );
}

/** Graceful static fallback shown when WebGL is disabled or unavailable. */
function Static3DFallback() {
  return (
    <div className="relative flex h-full min-h-[420px] w-full flex-col items-center justify-center overflow-hidden rounded-3xl border border-amber-500/15 bg-gradient-to-br from-[#16110E] via-[#1C120D] to-[#0B0908] p-8 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-300 shadow-lg">
        <Smartphone className="h-8 w-8" />
      </div>
      <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-300">
        Table 07 • Smart Dining
      </p>
      <h3 className="mt-2 text-xl font-extrabold text-white">
        Spatial Smart Dining Ecosystem
      </h3>
      <p className="mt-2 max-w-xs text-xs leading-relaxed text-stone-300">
        Scan any table QR code to connect diners, kitchen screens, and instant GST checkout in
        real time.
      </p>
      <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-[11px] font-semibold text-stone-200">
        <QrCode className="h-3.5 w-3.5 text-amber-400" />
        <span>Real-Time WebSocket Sync</span>
      </div>
    </div>
  );
}

export default function DiningHero3D({ preset, onSelectPreset }: DiningHero3DProps) {
  const [webglSupported, setWebglSupported] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    try {
      const canvas = document.createElement("canvas");
      const gl =
        canvas.getContext("webgl2") ||
        canvas.getContext("webgl") ||
        canvas.getContext("experimental-webgl");
      if (!gl) {
        setWebglSupported(false);
      }
    } catch {
      setWebglSupported(false);
    }

    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => {
      window.removeEventListener("resize", checkMobile);
      document.body.style.cursor = "auto";
    };
  }, []);

  if (!webglSupported) {
    return <Static3DFallback />;
  }

  return (
    <div className="relative h-[420px] w-full overflow-hidden rounded-3xl sm:h-[490px] lg:h-[530px]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_48%,rgba(245,158,11,0.22),rgba(20,16,14,0.38)_50%,transparent_76%)]"
      />

      {!isReady && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#0B0908]/75 backdrop-blur-xs">
          <SparklesIcon className="h-5 w-5 animate-pulse text-amber-400" />
          <span className="text-xs font-semibold tracking-wide text-stone-300">
            Booting 3D Spatial Engine…
          </span>
        </div>
      )}

      <Suspense fallback={null}>
        <Canvas
          camera={{ position: [0, 0.85, 4.35], fov: 39, near: 0.1, far: 40 }}
          dpr={isMobile ? 1 : [1, 2]}
          performance={{ min: 0.5 }}
          gl={{ antialias: true, powerPreference: "high-performance", alpha: true }}
          onCreated={() => setIsReady(true)}
        >
          <ambientLight intensity={preset === "evening" ? 0.36 : 0.55} color="#FFF7ED" />
          <directionalLight
            position={[3.5, 4.5, 3.5]}
            intensity={preset === "evening" ? 1.15 : 1.7}
            color="#FFE8C8"
          />
          <pointLight
            position={[-3, 1.8, -2]}
            intensity={1.35}
            color="#F59E0B"
            distance={10}
          />

          <AdvancedSpatialCore preset={preset} onSelectPreset={onSelectPreset} />

          <OrbitControls
            enableZoom={false}
            enablePan={false}
            autoRotate
            autoRotateSpeed={0.55}
            minPolarAngle={Math.PI / 3.2}
            maxPolarAngle={Math.PI / 1.85}
          />
        </Canvas>
      </Suspense>

      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-center justify-between text-[11px] font-medium text-stone-300/90">
        <span className="rounded-full border border-white/10 bg-[#0B0908]/70 px-3 py-1 backdrop-blur-md">
          Drag to orbit • Click 3D nodes
        </span>
        <span className="rounded-full border border-amber-400/25 bg-[#0B0908]/70 px-3 py-1 text-amber-200 backdrop-blur-md">
          {preset === "table"
            ? "01 • Live Mobile Menu"
            : preset === "qr"
              ? "02 • QR & NFC Prism"
              : "03 • Live KDS Telemetry"}
        </span>
      </div>
    </div>
  );
}
