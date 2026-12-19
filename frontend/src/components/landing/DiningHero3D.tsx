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

/** Smooth sculptural LatheGeometry for the luxury dining cloche dome. */
function createClocheDomeGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Smooth elliptical bell curve from rim (radius 0.56, y 0) to crown (radius 0.04, y 0.52)
    const angle = t * (Math.PI / 2);
    const radius = Math.max(0.01, Math.cos(angle) * 0.56);
    const y = Math.sin(angle) * 0.52;
    pts.push(new THREE.Vector2(radius, y));
  }
  return new THREE.LatheGeometry(pts, 48);
}

/** Smooth sculptural LatheGeometry for the architectural pedestal stem & base. */
function createPedestalGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.78),
    new THREE.Vector2(0.56, -0.78),
    new THREE.Vector2(0.52, -0.72),
    new THREE.Vector2(0.24, -0.66),
    new THREE.Vector2(0.11, -0.45),
    new THREE.Vector2(0.085, -0.18),
    new THREE.Vector2(0.18, -0.02),
    new THREE.Vector2(0.32, 0.02),
    new THREE.Vector2(0.01, 0.02),
  ];
  return new THREE.LatheGeometry(pts, 40);
}

/** Smooth LatheGeometry for porcelain charger plate with flared gold lip. */
function createPlateGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.005, 0.0),
    new THREE.Vector2(0.38, 0.0),
    new THREE.Vector2(0.46, 0.025),
    new THREE.Vector2(0.62, 0.065),
    new THREE.Vector2(0.64, 0.055),
    new THREE.Vector2(0.47, 0.012),
    new THREE.Vector2(0.36, -0.01),
    new THREE.Vector2(0.005, -0.01),
  ];
  return new THREE.LatheGeometry(pts, 48);
}

/** Sculpted crystal glass flute LatheGeometry. */
function createCrystalFluteGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.005, 0),
    new THREE.Vector2(0.11, 0),
    new THREE.Vector2(0.1, 0.015),
    new THREE.Vector2(0.018, 0.03),
    new THREE.Vector2(0.016, 0.24),
    new THREE.Vector2(0.095, 0.34),
    new THREE.Vector2(0.105, 0.56),
    new THREE.Vector2(0.095, 0.64),
    new THREE.Vector2(0.088, 0.64),
    new THREE.Vector2(0.096, 0.55),
    new THREE.Vector2(0.085, 0.35),
    new THREE.Vector2(0.005, 0.27),
  ];
  return new THREE.LatheGeometry(pts, 32);
}

/** Backlit Table QR Prism Texture. */
function createPrismQrTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 640;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#110D0B";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "rgba(253, 230, 138, 0.55)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(22, 22, canvas.width - 44, canvas.height - 44, 30);
    ctx.stroke();

    ctx.fillStyle = "#FDE68A";
    ctx.font = "800 20px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("TABLE 07 • SMART QR", canvas.width / 2, 74);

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
    ctx.fillText("SCAN • ORDER • PAY", canvas.width / 2, 504);

    ctx.fillStyle = "#34D399";
    ctx.font = "700 17px system-ui, -apple-system, sans-serif";
    ctx.fillText("GPS Guard & WhatsApp Bill", canvas.width / 2, 544);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Floating KDS & WhatsApp Settlement Hologram Texture. */
function createKdsHudTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 440;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#0F0C0A";
    ctx.fillRect(0, 0, 640, 440);

    ctx.strokeStyle = "rgba(253, 230, 138, 0.48)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(16, 16, 608, 408, 28);
    ctx.stroke();

    ctx.fillStyle = "#FDBA74";
    ctx.font = "800 20px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("LIVE KITCHEN • ETA & WHATSAPP", 44, 64);

    ctx.fillStyle = "#34D399";
    ctx.beginPath();
    ctx.arc(576, 56, 9, 0, Math.PI * 2);
    ctx.fill();

    const stages = [
      { label: "ROUND #2 FIRED", pct: "ETA 12m", color: "#FDE68A", y: 102, w: 460 },
      { label: "CHEF PREPARING", pct: "84% Ready", color: "#FB923C", y: 192, w: 410 },
      { label: "PAID • WHATSAPP BILL", pct: "Delivered ✓", color: "#34D399", y: 282, w: 510 },
    ];

    stages.forEach((s) => {
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      ctx.beginPath();
      ctx.roundRect(44, s.y, 552, 72, 18);
      ctx.fill();

      ctx.fillStyle = "#FAFAF9";
      ctx.font = "700 20px system-ui, -apple-system, sans-serif";
      ctx.fillText(s.label, 66, s.y + 34);

      ctx.fillStyle = "#D6D3D1";
      ctx.font = "700 16px system-ui, -apple-system, sans-serif";
      ctx.fillText(s.pct, 455, s.y + 34);

      ctx.fillStyle = "rgba(255,255,255,0.1)";
      ctx.beginPath();
      ctx.roundRect(66, s.y + 46, 504, 10, 5);
      ctx.fill();
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.roundRect(66, s.y + 46, s.w * 0.85, 10, 5);
      ctx.fill();
    });

    ctx.fillStyle = "#A8A29E";
    ctx.font = "600 16px system-ui, -apple-system, sans-serif";
    ctx.fillText("Bilingual EN/हिंदी • Allergen Guard • Verified GPS", 44, 392);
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
        boost ? 1.0 : 0.4,
        Math.min(delta, 0.05) * 3
      );
    }
  });

  return (
    <mesh position={[0, -0.94, 0]} rotation={[-Math.PI / 2, 0, 0]}>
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

            float ripple = sin(dist * 16.0 - uTime * 2.0) * 0.5 + 0.5;
            float ringMask = smoothstep(0.92, 0.99, ripple) * (1.0 - dist);

            vec2 gridUv = centered * 7.0;
            vec2 g = abs(fract(gridUv - 0.5) - 0.5);
            float line = 1.0 - smoothstep(0.0, 0.045, min(g.x, g.y));
            float gridFade = line * 0.22 * (1.0 - smoothstep(0.25, 0.98, dist));

            float coreGlow = exp(-dist * 3.2) * (0.45 + 0.35 * uBoost);

            vec3 amber = vec3(0.96, 0.62, 0.05);
            vec3 gold = vec3(0.99, 0.88, 0.54);
            vec3 color = mix(amber, gold, ringMask + coreGlow);

            float alpha = (ringMask * 0.32 + gridFade + coreGlow * 0.42) * smoothstep(1.0, 0.52, dist);
            gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.85));
          }
        `}
      />
    </mesh>
  );
}

/** Rising Golden Aroma / Steam Particles around the open dish. */
function RisingAromaParticles({
  count = 36,
  active,
}: {
  count?: number;
  active: boolean;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const particles = useMemo(() => {
    return Array.from({ length: count }, (_, idx) => ({
      angle: (idx / count) * Math.PI * 2,
      radius: 0.16 + ((idx * 17) % 100) / 170,
      yOffset: ((idx * 29) % 100) / 70,
      speed: 0.22 + ((idx * 11) % 10) * 0.025,
      scale: 0.01 + ((idx * 7) % 5) * 0.003,
    }));
  }, [count]);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const t = clock.getElapsedTime();

    particles.forEach((p, i) => {
      const y = 0.02 + ((p.yOffset + t * p.speed) % 1.25);
      const swirl = p.angle + t * 0.45 + y * 1.4;
      const spread = p.radius * (0.65 + y * 0.45);
      dummy.position.set(Math.cos(swirl) * spread, y, Math.sin(swirl) * spread);
      dummy.rotation.set(t * 0.9 + i, t * 0.6, 0);
      dummy.scale.setScalar(p.scale * (active ? 1.35 : 0.8));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
      <octahedronGeometry args={[1, 0]} />
      <meshStandardMaterial
        color="#FEF3C7"
        emissive="#F59E0B"
        emissiveIntensity={active ? 2.6 : 1.5}
        roughness={0.2}
      />
    </instancedMesh>
  );
}

/** Sculptural Luxury Bistro Table, Levitating Brushed-Gold Cloche, Illuminated QR Stand & KDS Arc. */
function SmartBistroSculpture({
  preset,
  onSelectPreset,
}: {
  preset: ScenePreset;
  onSelectPreset?: (preset: ScenePreset) => void;
}) {
  const rigRef = useRef<THREE.Group>(null);
  const clocheRef = useRef<THREE.Group>(null);
  const dishCoreRef = useRef<THREE.Group>(null);
  const gpsRingRef = useRef<THREE.Mesh>(null);
  const qrStandRef = useRef<THREE.Group>(null);
  const kdsHudRef = useRef<THREE.Group>(null);
  const candleFlameRef = useRef<THREE.Mesh>(null);

  const clocheGeo = useMemo(() => createClocheDomeGeometry(), []);
  const pedestalGeo = useMemo(() => createPedestalGeometry(), []);
  const plateGeo = useMemo(() => createPlateGeometry(), []);
  const fluteGeo = useMemo(() => createCrystalFluteGeometry(), []);
  const qrSlabGeo = useMemo(() => createRoundedSlabGeometry(0.56, 0.7, 0.08, 0.06), []);
  const kdsSlabGeo = useMemo(() => createRoundedSlabGeometry(1.18, 0.8, 0.045, 0.07), []);

  const qrTexture = useMemo(() => createPrismQrTexture(), []);
  const kdsTexture = useMemo(() => createKdsHudTexture(), []);

  useEffect(() => {
    return () => {
      clocheGeo.dispose();
      pedestalGeo.dispose();
      plateGeo.dispose();
      fluteGeo.dispose();
      qrSlabGeo.dispose();
      kdsSlabGeo.dispose();
      qrTexture.dispose();
      kdsTexture.dispose();
    };
  }, [
    clocheGeo,
    pedestalGeo,
    plateGeo,
    fluteGeo,
    qrSlabGeo,
    kdsSlabGeo,
    qrTexture,
    kdsTexture,
  ]);

  useFrame(({ clock, pointer }, delta) => {
    const t = clock.getElapsedTime();
    const dt = Math.min(delta, 0.05);

    if (rigRef.current) {
      const baseRotY =
        preset === "table" ? -0.15 : preset === "qr" ? 0.35 : 0.18;
      const targetRotY = baseRotY + pointer.x * 0.24;
      const targetRotX = -pointer.y * 0.08;

      rigRef.current.rotation.y = THREE.MathUtils.lerp(rigRef.current.rotation.y, targetRotY, dt * 2.5);
      rigRef.current.rotation.x = THREE.MathUtils.lerp(rigRef.current.rotation.x, targetRotX, dt * 2.5);
    }

    // Levitating Cloche opens smoothly in "table" mode, hovers lower in "qr", glides in "evening"
    if (clocheRef.current) {
      const targetY =
        preset === "table"
          ? 0.62 + Math.sin(t * 1.8) * 0.04
          : preset === "evening"
          ? 0.46 + Math.sin(t * 1.4) * 0.03
          : 0.14;
      const targetTiltZ = preset === "table" ? -0.14 : 0;
      clocheRef.current.position.y = THREE.MathUtils.lerp(clocheRef.current.position.y, targetY, dt * 3.2);
      clocheRef.current.rotation.z = THREE.MathUtils.lerp(clocheRef.current.rotation.z, targetTiltZ, dt * 3.0);
      clocheRef.current.rotation.y = t * 0.22;
    }

    // Signature Culinary Sculpture rotating gently above the porcelain plate
    if (dishCoreRef.current) {
      dishCoreRef.current.rotation.y = t * 0.55;
      const dishScale = preset === "table" ? 1.08 : 0.9;
      dishCoreRef.current.scale.setScalar(
        THREE.MathUtils.lerp(dishCoreRef.current.scale.x, dishScale, dt * 3.2)
      );
    }

    // Table edge GPS & WebSocket telemetry ring pulse
    if (gpsRingRef.current) {
      gpsRingRef.current.rotation.z = t * 0.3;
      const scalePulse = 1 + Math.sin(t * 2.2) * 0.015;
      gpsRingRef.current.scale.set(scalePulse, scalePulse, 1);
    }

    // Highlight QR stand when preset === "qr"
    if (qrStandRef.current) {
      const s = THREE.MathUtils.lerp(qrStandRef.current.scale.x, preset === "qr" ? 1.24 : 0.98, dt * 3.4);
      qrStandRef.current.scale.setScalar(s);
    }

    // Highlight KDS Hologram HUD when preset === "evening"
    if (kdsHudRef.current) {
      const s = THREE.MathUtils.lerp(
        kdsHudRef.current.scale.x,
        preset === "evening" ? 1.18 : 0.92,
        dt * 3.4
      );
      kdsHudRef.current.scale.setScalar(s);
    }

    // Flickering warm candle orb
    if (candleFlameRef.current) {
      const f = 1 + Math.sin(t * 9.5) * 0.08 + Math.cos(t * 14) * 0.05;
      candleFlameRef.current.scale.set(f, f * 1.25, f);
    }
  });

  const setCursor = (on: boolean) => {
    document.body.style.cursor = on ? "pointer" : "auto";
  };

  return (
    <group ref={rigRef} position={[0, -0.14, 0]}>
      <SpatialShaderFloor boost={preset === "evening"} />

      {/* Architectural Pedestal + Obsidian Marble Bistro Tabletop */}
      <group position={[0, -0.16, 0]}>
        <mesh geometry={pedestalGeo}>
          <meshStandardMaterial color="#D4A359" roughness={0.22} metalness={0.92} />
        </mesh>

        {/* Main Obsidian Marble Tabletop */}
        <mesh position={[0, 0.04, 0]}>
          <cylinderGeometry args={[1.38, 1.32, 0.08, 64]} />
          <meshPhysicalMaterial
            color="#171412"
            roughness={0.14}
            metalness={0.22}
            clearcoat={0.95}
            clearcoatRoughness={0.08}
          />
        </mesh>

        {/* Brushed Brass Table Rim Bezel */}
        <mesh position={[0, 0.045, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.38, 0.018, 16, 72]} />
          <meshStandardMaterial color="#EAB308" roughness={0.2} metalness={0.94} />
        </mesh>

        {/* Glowing GPS Geofence & Telemetry Inlay Ring */}
        <mesh ref={gpsRingRef} position={[0, 0.085, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.14, 1.18, 72]} />
          <meshStandardMaterial
            color="#FDE68A"
            emissive={preset === "qr" ? "#34D399" : "#F59E0B"}
            emissiveIntensity={preset === "qr" ? 2.2 : 1.3}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* Centerpiece: Porcelain Charger Plate + Signature Dish + Levitating Gold Cloche (Clickable -> "table") */}
      <group
        position={[-0.14, -0.05, 0.08]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectPreset?.("table");
        }}
        onPointerOver={() => setCursor(true)}
        onPointerOut={() => setCursor(false)}
      >
        {/* Porcelain Plate */}
        <mesh geometry={plateGeo}>
          <meshPhysicalMaterial
            color="#F5F1EA"
            roughness={0.12}
            metalness={0.06}
            clearcoat={1}
            clearcoatRoughness={0.06}
          />
        </mesh>
        <mesh position={[0, 0.062, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.625, 0.008, 10, 64]} />
          <meshStandardMaterial color="#D4A359" roughness={0.18} metalness={0.92} />
        </mesh>

        {/* Plated Artisan Culinary Centerpiece */}
        <group ref={dishCoreRef} position={[0, 0.07, 0]}>
          <mesh position={[0, 0.05, 0]}>
            <cylinderGeometry args={[0.24, 0.28, 0.09, 32]} />
            <meshStandardMaterial color="#9A3412" roughness={0.42} metalness={0.15} />
          </mesh>
          <mesh position={[0, 0.12, 0]}>
            <torusKnotGeometry args={[0.14, 0.042, 64, 16]} />
            <meshStandardMaterial
              color="#F59E0B"
              emissive="#EA580C"
              emissiveIntensity={preset === "table" ? 0.55 : 0.25}
              roughness={0.28}
              metalness={0.45}
            />
          </mesh>
          <mesh position={[0, 0.22, 0]}>
            <octahedronGeometry args={[0.07, 0]} />
            <meshStandardMaterial
              color="#FEF3C7"
              emissive="#F59E0B"
              emissiveIntensity={1.6}
              roughness={0.15}
              metalness={0.8}
            />
          </mesh>
          <pointLight
            position={[0, 0.35, 0]}
            color="#F59E0B"
            intensity={preset === "table" ? 2.4 : 1.1}
            distance={3.5}
          />
        </group>

        {/* Levitating Sculpted Brushed-Gold Cloche Dome */}
        <group ref={clocheRef} position={[0, 0.56, 0]}>
          <mesh geometry={clocheGeo}>
            <meshPhysicalMaterial
              color="#E7C27D"
              roughness={0.16}
              metalness={0.92}
              clearcoat={0.75}
              clearcoatRoughness={0.12}
              side={THREE.DoubleSide}
            />
          </mesh>
          {/* Glowing Base Rim */}
          <mesh position={[0, 0.005, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.56, 0.015, 12, 56]} />
            <meshStandardMaterial
              color="#FEF3C7"
              emissive="#F59E0B"
              emissiveIntensity={preset === "table" ? 2.2 : 0.9}
              roughness={0.2}
              metalness={0.85}
            />
          </mesh>
          {/* Cloche Finial Handle */}
          <mesh position={[0, 0.55, 0]}>
            <sphereGeometry args={[0.055, 24, 24]} />
            <meshStandardMaterial color="#FDE68A" roughness={0.15} metalness={0.95} />
          </mesh>
        </group>

        <RisingAromaParticles count={34} active={preset === "table"} />
      </group>

      {/* Tabletop Accessory: Sculpted Crystal Drink Flute */}
      <group position={[-0.88, -0.075, -0.22]}>
        <mesh geometry={fluteGeo}>
          <meshPhysicalMaterial
            color="#FFFBEB"
            roughness={0.05}
            metalness={0.05}
            clearcoat={1}
            transparent
            opacity={0.42}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[0, 0.45, 0]}>
          <cylinderGeometry args={[0.078, 0.068, 0.19, 24]} />
          <meshStandardMaterial
            color="#EA580C"
            emissive="#F59E0B"
            emissiveIntensity={0.6}
            transparent
            opacity={0.75}
          />
        </mesh>
      </group>

      {/* Ambient Evening Bistro Candle Lamp */}
      <group position={[-0.78, -0.075, 0.52]}>
        <mesh position={[0, 0.08, 0]}>
          <cylinderGeometry args={[0.09, 0.11, 0.16, 24]} />
          <meshStandardMaterial color="#292524" roughness={0.3} metalness={0.85} />
        </mesh>
        <mesh ref={candleFlameRef} position={[0, 0.21, 0]}>
          <sphereGeometry args={[0.045, 16, 16]} />
          <meshStandardMaterial
            color="#FEF3C7"
            emissive="#F97316"
            emissiveIntensity={preset === "evening" ? 4.0 : 2.2}
          />
        </mesh>
        <pointLight
          position={[0, 0.26, 0]}
          color="#FB923C"
          intensity={preset === "evening" ? 2.4 : 0.9}
          distance={3}
        />
      </group>

      {/* Clickable Node 2: Backlit Crystal QR Stand on Tabletop (Clickable -> "qr") */}
      <Float speed={1.5} rotationIntensity={0.03} floatIntensity={0.06}>
        <group
          ref={qrStandRef}
          position={[0.78, 0.34, 0.36]}
          rotation={[-0.06, -0.35, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectPreset?.("qr");
          }}
          onPointerOver={() => setCursor(true)}
          onPointerOut={() => setCursor(false)}
        >
          {/* Stand Weighted Base */}
          <mesh position={[0, -0.37, 0]}>
            <cylinderGeometry args={[0.22, 0.27, 0.07, 32]} />
            <meshStandardMaterial color="#1C1917" roughness={0.25} metalness={0.88} />
          </mesh>
          <mesh position={[0, -0.33, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.21, 0.01, 10, 40]} />
            <meshStandardMaterial
              color="#34D399"
              emissive="#10B981"
              emissiveIntensity={preset === "qr" ? 3.0 : 1.2}
            />
          </mesh>
          <mesh geometry={qrSlabGeo}>
            <meshPhysicalMaterial
              color="#F5F5F4"
              roughness={0.08}
              metalness={0.12}
              clearcoat={1}
              transparent
              opacity={0.28}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 0, 0.046]}>
            <planeGeometry args={[0.48, 0.62]} />
            <meshStandardMaterial
              map={qrTexture}
              roughness={0.18}
              emissive="#FFF7ED"
              emissiveMap={qrTexture}
              emissiveIntensity={preset === "qr" ? 0.8 : 0.4}
              side={THREE.FrontSide}
            />
          </mesh>
          <mesh position={[0, 0, -0.046]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.48, 0.62]} />
            <meshStandardMaterial
              map={qrTexture}
              roughness={0.18}
              emissive="#FFF7ED"
              emissiveMap={qrTexture}
              emissiveIntensity={preset === "qr" ? 0.8 : 0.4}
              side={THREE.FrontSide}
            />
          </mesh>
        </group>
      </Float>

      {/* Clickable Node 3: Floating Holographic KDS & WhatsApp Telemetry HUD (Clickable -> "evening") */}
      <Float speed={1.4} rotationIntensity={0.06} floatIntensity={0.1}>
        <group
          ref={kdsHudRef}
          position={[0.46, 0.84, -0.82]}
          rotation={[0.08, -0.22, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectPreset?.("evening");
          }}
          onPointerOver={() => setCursor(true)}
          onPointerOut={() => setCursor(false)}
        >
          <mesh geometry={kdsSlabGeo}>
            <meshPhysicalMaterial
              color="#F5F5F4"
              roughness={0.1}
              metalness={0.15}
              clearcoat={1}
              transparent
              opacity={0.24}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 0, 0.032]}>
            <planeGeometry args={[1.08, 0.72]} />
            <meshStandardMaterial
              map={kdsTexture}
              roughness={0.18}
              emissive="#FFF7ED"
              emissiveMap={kdsTexture}
              emissiveIntensity={preset === "evening" ? 0.8 : 0.4}
              side={THREE.FrontSide}
            />
          </mesh>
          <mesh position={[0, 0, -0.032]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[1.08, 0.72]} />
            <meshStandardMaterial
              map={kdsTexture}
              roughness={0.18}
              emissive="#FFF7ED"
              emissiveMap={kdsTexture}
              emissiveIntensity={preset === "evening" ? 0.8 : 0.4}
              side={THREE.FrontSide}
            />
          </mesh>
        </group>
      </Float>

      <Sparkles
        count={26}
        scale={[4.2, 2.5, 4.2]}
        position={[0, 0.3, 0]}
        size={1.6}
        speed={0.35}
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
        Table 07 • Smart Bistro
      </p>
      <h3 className="mt-2 text-xl font-extrabold text-white">
        Interactive Smart Dining Table
      </h3>
      <p className="mt-2 max-w-xs text-xs leading-relaxed text-stone-300">
        Scan any table QR code to connect diners, kitchen screens, and instant WhatsApp GST bills
        in real time.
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
            Loading 3D Bistro Table…
          </span>
        </div>
      )}

      <Suspense fallback={null}>
        <Canvas
          camera={{ position: [0.15, 1.18, 4.15], fov: 39, near: 0.1, far: 40 }}
          dpr={isMobile ? 1 : [1, 2]}
          performance={{ min: 0.5 }}
          gl={{ antialias: true, powerPreference: "high-performance", alpha: true }}
          onCreated={() => setIsReady(true)}
        >
          <ambientLight intensity={preset === "evening" ? 0.42 : 0.65} color="#FFF7ED" />
          <directionalLight
            position={[3.5, 4.8, 3.5]}
            intensity={preset === "evening" ? 1.3 : 1.9}
            color="#FFE8C8"
          />
          <pointLight
            position={[-3, 1.8, -2]}
            intensity={1.4}
            color="#F59E0B"
            distance={10}
          />

          <SmartBistroSculpture preset={preset} onSelectPreset={onSelectPreset} />

          <OrbitControls
            enableZoom={false}
            enablePan={false}
            autoRotate
            autoRotateSpeed={0.5}
            minPolarAngle={Math.PI / 3.4}
            maxPolarAngle={Math.PI / 1.9}
          />
        </Canvas>
      </Suspense>

      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-center justify-between text-[11px] font-medium text-stone-300/90">
        <span className="rounded-full border border-white/10 bg-[#0B0908]/70 px-3 py-1 backdrop-blur-md">
          Drag to orbit • Click cloche, QR or HUD
        </span>
        <span className="rounded-full border border-amber-400/25 bg-[#0B0908]/70 px-3 py-1 text-amber-200 backdrop-blur-md">
          {preset === "table"
            ? "01 • Signature Cloche & Dish"
            : preset === "qr"
              ? "02 • Smart QR Stand"
              : "03 • Live KDS & WhatsApp"}
        </span>
      </div>
    </div>
  );
}
