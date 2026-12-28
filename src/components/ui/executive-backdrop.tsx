'use client';

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

function createGlowTexture(): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.28, 'rgba(125, 224, 255, 0.85)');
  gradient.addColorStop(0.62, 'rgba(37, 99, 235, 0.25)');
  gradient.addColorStop(1, 'rgba(37, 99, 235, 0)');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export function ExecutiveBackdrop() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / Math.max(height, 1), 0.1, 160);
    camera.position.set(0.5, 0.2, 18.6);

    // Iluminação de Estúdio Executivo (5 luzes)
    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x0a2463, 1.38);
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.9);
    dirLight.position.set(8, 10, 12);

    const cyanLight = new THREE.PointLight(0x00d2ff, 44, 48);
    cyanLight.position.set(6, 4, 6);

    const tealLight = new THREE.PointLight(0x2dd4bf, 36, 46);
    tealLight.position.set(-7, -4, 5);

    const cobaltLight = new THREE.PointLight(0x2563eb, 36, 48);
    cobaltLight.position.set(0, -6, 9);

    scene.add(hemiLight, dirLight, cyanLight, tealLight, cobaltLight);

    // Constelação Determinística (PRNG seed = 4219, 84 nós)
    let seed = 4219;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const NODE_COUNT = 84;
    const palette = [
      new THREE.Color('#00D2FF'),
      new THREE.Color('#38BDF8'),
      new THREE.Color('#60A5FA'),
      new THREE.Color('#2DD4BF'),
      new THREE.Color('#818CF8'),
    ];

    const positions = new Float32Array(NODE_COUNT * 3);
    const colors = new Float32Array(NODE_COUNT * 3);
    const nodeVectors: THREE.Vector3[] = [];

    for (let i = 0; i < NODE_COUNT; i++) {
      const x = nextRand() * 32 - 16;
      const y = nextRand() * 19 - 9.5;
      const z = nextRand() * 20 - 13;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      nodeVectors.push(new THREE.Vector3(x, y, z));

      const color = palette[i % palette.length];
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    const constellationGroup = new THREE.Group();
    scene.add(constellationGroup);

    const pointsGeometry = new THREE.BufferGeometry();
    pointsGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pointsGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const glowTexture = createGlowTexture();
    const pointsMaterial = new THREE.PointsMaterial({
      size: 0.52,
      map: glowTexture || undefined,
      vertexColors: true,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const pointsMesh = new THREE.Points(pointsGeometry, pointsMaterial);
    constellationGroup.add(pointsMesh);

    const edgeCoords: number[] = [];
    const connectionCounts = new Int32Array(NODE_COUNT);

    for (let i = 0; i < NODE_COUNT; i++) {
      for (let j = i + 1; j < NODE_COUNT; j++) {
        if (connectionCounts[i] >= 3 || connectionCounts[j] >= 3) continue;
        if (nodeVectors[i].distanceTo(nodeVectors[j]) < 5.4) {
          edgeCoords.push(
            nodeVectors[i].x,
            nodeVectors[i].y,
            nodeVectors[i].z,
            nodeVectors[j].x,
            nodeVectors[j].y,
            nodeVectors[j].z
          );
          connectionCounts[i]++;
          connectionCounts[j]++;
        }
      }
    }

    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(edgeCoords, 3));
    const lineMaterial = new THREE.LineBasicMaterial({
      color: 0x2563eb,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const lineSegments = new THREE.LineSegments(lineGeometry, lineMaterial);
    constellationGroup.add(lineSegments);

    // 4 Esculturas Translúcidas em MeshPhysicalMaterial
    const torusGeo = new THREE.TorusGeometry(2.35, 0.46, 32, 96);
    const frostedGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      reflectivity: 0.9,
      transparent: true,
      opacity: 0.2,
    });
    const torusMesh = new THREE.Mesh(torusGeo, frostedGlassMat);
    torusMesh.position.set(8.2, 3.4, -3.5);
    scene.add(torusMesh);

    const haloGeo = new THREE.TorusGeometry(3.8, 0.032, 16, 120);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.26,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.position.set(8.2, 3.4, -3.9);
    scene.add(haloMesh);

    const icoGeo = new THREE.IcosahedronGeometry(1.6, 1);
    const deepCobaltGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x2563eb,
      roughness: 0.18,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
      transparent: true,
      opacity: 0.17,
    });
    const icoMesh = new THREE.Mesh(icoGeo, deepCobaltGlassMat);
    icoMesh.position.set(-8.6, -0.5, -2.5);
    scene.add(icoMesh);

    const icoEdgesGeo = new THREE.EdgesGeometry(icoGeo);
    const icoEdgesMat = new THREE.LineBasicMaterial({
      color: 0x00d2ff,
      transparent: true,
      opacity: 0.28,
    });
    const icoWireframe = new THREE.LineSegments(icoEdgesGeo, icoEdgesMat);
    icoMesh.add(icoWireframe);

    const sphereGeo = new THREE.SphereGeometry(1.75, 40, 40);
    const tealGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x2dd4bf,
      roughness: 0.16,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.19,
    });
    const sphereMesh = new THREE.Mesh(sphereGeo, tealGlassMat);
    sphereMesh.position.set(5.8, -3.6, -4.2);
    scene.add(sphereMesh);

    // ResizeObserver
    const handleResize = () => {
      if (!renderer || !container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(container.clientHeight || window.innerHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // Render frame único se prefers-reduced-motion: reduce
    if (prefersReducedMotion) {
      torusMesh.rotation.set(0.55, 0.35, 0);
      haloMesh.rotation.set(-0.4, 0.6, 0.2);
      icoMesh.rotation.set(0.35, 0.5, 0.15);
      camera.lookAt(0, 0, -2);
      renderer.render(scene, camera);

      return () => {
        resizeObserver.disconnect();
        pointsGeometry.dispose();
        pointsMaterial.dispose();
        glowTexture?.dispose();
        lineGeometry.dispose();
        lineMaterial.dispose();
        torusGeo.dispose();
        frostedGlassMat.dispose();
        haloGeo.dispose();
        haloMat.dispose();
        icoGeo.dispose();
        deepCobaltGlassMat.dispose();
        icoEdgesGeo.dispose();
        icoEdgesMat.dispose();
        sphereGeo.dispose();
        tealGlassMat.dispose();
        renderer?.dispose();
        if (renderer?.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }

    let targetX = 0;
    let targetY = 0;
    let smoothX = 0;
    let smoothY = 0;

    const handlePointerMove = (event: PointerEvent) => {
      const nx = (event.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const ny = -(event.clientY / Math.max(window.innerHeight, 1)) * 2 + 1;
      targetX = nx * 1.4;
      targetY = ny * 0.9;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    let rafId = 0;
    let isHidden = document.visibilityState === 'hidden';
    const startTime = performance.now();

    const animate = (now: number) => {
      if (isHidden || !renderer) return;
      rafId = window.requestAnimationFrame(animate);

      const t = (now - startTime) * 0.001;

      smoothX += (targetX - smoothX) * 0.04;
      smoothY += (targetY - smoothY) * 0.04;

      camera.position.x += (0.5 + smoothX * 0.65 - camera.position.x) * 0.08;
      camera.position.y += (0.2 + smoothY * 0.45 - camera.position.y) * 0.08;
      camera.lookAt(smoothX * 0.2, smoothY * 0.12, -2);

      constellationGroup.rotation.y = t * 0.025;
      constellationGroup.rotation.x = Math.sin(t * 0.18) * 0.04;

      torusMesh.rotation.x = 0.45 + t * 0.16;
      torusMesh.rotation.y = t * 0.22;
      torusMesh.position.y = 3.4 + Math.sin(t * 0.7) * 0.35;

      haloMesh.position.set(torusMesh.position.x, torusMesh.position.y, torusMesh.position.z - 0.4);
      haloMesh.rotation.x = -0.35 - t * 0.12;
      haloMesh.rotation.y = -t * 0.28;
      haloMesh.rotation.z = t * 0.08;

      icoMesh.rotation.x = t * 0.2;
      icoMesh.rotation.y = -t * 0.26;
      icoMesh.position.y = -0.5 + Math.cos(t * 0.65) * 0.4;

      sphereMesh.position.y = -3.6 + Math.sin(t * 0.55 + 1.2) * 0.35;
      sphereMesh.rotation.y = t * 0.14;

      renderer.render(scene, camera);
    };

    const handleVisibilityChange = () => {
      isHidden = document.visibilityState === 'hidden';
      if (isHidden) {
        window.cancelAnimationFrame(rafId);
      } else {
        rafId = window.requestAnimationFrame(animate);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (!isHidden) {
      rafId = window.requestAnimationFrame(animate);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      resizeObserver.disconnect();

      pointsGeometry.dispose();
      pointsMaterial.dispose();
      glowTexture?.dispose();
      lineGeometry.dispose();
      lineMaterial.dispose();
      torusGeo.dispose();
      frostedGlassMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      icoGeo.dispose();
      deepCobaltGlassMat.dispose();
      icoEdgesGeo.dispose();
      icoEdgesMat.dispose();
      sphereGeo.dispose();
      tealGlassMat.dispose();
      renderer?.dispose();

      if (renderer?.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0">
      {/* Camada 1: Gradiente CSS Radial Glacial */}
      <div
        className="fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(circle at 14% 18%, rgba(56,189,248,0.22) 0%, transparent 42%), radial-gradient(circle at 86% 80%, rgba(45,212,191,0.22) 0%, transparent 44%), radial-gradient(circle at 52% 46%, #F8FBFF 0%, #E6EFFC 100%)',
        }}
      />
      {/* Camada 2: Palco WebGL Three.js */}
      <div ref={containerRef} className="fixed inset-0 z-[1] overflow-hidden" />
    </div>
  );
}
