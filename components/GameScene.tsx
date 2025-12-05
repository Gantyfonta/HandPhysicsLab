
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useRef, useState, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Environment, Sphere, Cylinder } from '@react-three/drei';
import * as THREE from 'three';
import { FaceLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { COLORS, PhysicsObject, TrackingResults } from '../types';
import { 
    BOX_WIDTH, BOX_HEIGHT, BOX_DEPTH, 
    GRAVITY, FRICTION, WALL_BOUNCE, 
    INITIAL_OBJECT_COUNT, 
    OBJECT_MIN_RADIUS, OBJECT_MAX_RADIUS,
    HAND_NODE_RADIUS
} from '../constants';
import { mapHandToWorld } from '../hooks/useMediaPipe';

interface GameSceneProps {
  lastResultsRef: React.MutableRefObject<TrackingResults>;
}

// --- FACE VISUALIZATION ---
const FaceMesh: React.FC<{ landmarks: NormalizedLandmark[] }> = ({ landmarks }) => {
    const meshRef = useRef<THREE.LineSegments>(null);
    
    // Create geometry once
    const geometry = useMemo(() => {
        const geo = new THREE.BufferGeometry();
        // FaceLandmarker has 478 landmarks. 
        // We use the TESSELATION indices for the wireframe.
        const indices = FaceLandmarker.FACE_LANDMARKS_TESSELATION.flatMap(c => [c.start, c.end]);
        geo.setIndex(indices);
        
        const positions = new Float32Array(478 * 3);
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        return geo;
    }, []);

    useFrame(() => {
        if (!meshRef.current || !landmarks || landmarks.length === 0) return;
        
        const positions = meshRef.current.geometry.attributes.position.array as Float32Array;
        
        // Map landmarks to world space
        // We push the face further back in Z and scale it up slightly for effect
        const faceScale = 1.5;
        const zOffset = -5; // Behind the play area

        for (let i = 0; i < landmarks.length; i++) {
            const lm = landmarks[i];
            const worldPos = mapHandToWorld(lm.x, lm.y, lm.z);
            
            positions[i * 3] = worldPos.x * faceScale;
            positions[i * 3 + 1] = worldPos.y * faceScale;
            // Compress Z depth for face to keep it flatter in background
            positions[i * 3 + 2] = (worldPos.z * 0.5) + zOffset; 
        }
        
        meshRef.current.geometry.attributes.position.needsUpdate = true;
    });

    if (!landmarks) return null;

    return (
        <lineSegments ref={meshRef} geometry={geometry}>
            <lineBasicMaterial color="#44aaff" transparent opacity={0.3} linewidth={1} />
        </lineSegments>
    );
};

// --- HAND VISUALIZATION ---
const HandMesh: React.FC<{ 
    landmarks: NormalizedLandmark[], 
    color: string, 
    isRight: boolean 
}> = ({ landmarks, color, isRight }) => {
    
    const palmRef = useRef<THREE.Mesh>(null);
    const fingerRefs = useRef<THREE.Mesh[]>([]);
    
    // Pre-allocate joint vectors
    const jointVecs = useMemo(() => Array(21).fill(0).map(() => new THREE.Vector3()), []);

    // Palm Geometry Indices (Fan from wrist)
    // 0: Wrist, 1: ThumbCMC, 5: IndexMCP, 9: MiddleMCP, 13: RingMCP, 17: PinkyMCP
    const palmGeometry = useMemo(() => {
        const geo = new THREE.BufferGeometry();
        // We need vertices for 0, 1, 5, 9, 13, 17
        // But we'll just update a generic buffer and pick the right ones, 
        // OR easier: just map specific vertices for the palm.
        // Let's use 6 vertices: Wrist(0), Thumb(1), Index(5), Middle(9), Ring(13), Pinky(17)
        const vertices = new Float32Array(6 * 3); 
        geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
        
        // Faces (Fan style)
        // 0-1-5, 0-5-9, 0-9-13, 0-13-17
        const indices = [
            0, 1, 2,  // Wrist-Thumb-Index
            0, 2, 3,  // Wrist-Index-Middle
            0, 3, 4,  // Wrist-Middle-Ring
            0, 4, 5   // Wrist-Ring-Pinky
        ];
        geo.setIndex(indices);
        geo.computeVertexNormals();
        return geo;
    }, []);

    // Finger connections (Start -> End)
    const fingers = useMemo(() => [
        [1, 2], [2, 3], [3, 4],       // Thumb
        [5, 6], [6, 7], [7, 8],       // Index
        [9, 10], [10, 11], [11, 12],  // Middle
        [13, 14], [14, 15], [15, 16], // Ring
        [17, 18], [18, 19], [19, 20]  // Pinky
    ], []);

    useFrame(() => {
        if (!landmarks || landmarks.length === 0) return;

        // 1. Calculate Positions
        // Calculate scale/depth offset similar to GameScene logic
        const p0 = landmarks[0];
        const p9 = landmarks[9];
        
        if (p0 && p9) {
            const dx = p0.x - p9.x;
            const dy = p0.y - p9.y;
            const handScale = Math.sqrt(dx*dx + dy*dy);
            const zDepthOffset = (handScale - 0.15) * -25.0; 

            for(let i=0; i<21; i++) {
                const lm = landmarks[i];
                if (lm) {
                    const pos = mapHandToWorld(lm.x, lm.y, lm.z);
                    pos.z += zDepthOffset;
                    jointVecs[i].copy(pos);
                }
            }
        }

        // 2. Update Palm Mesh
        if (palmRef.current) {
            const posAttr = palmRef.current.geometry.attributes.position;
            const palmIndices = [0, 1, 5, 9, 13, 17];
            
            for(let i=0; i<palmIndices.length; i++) {
                const idx = palmIndices[i];
                const v = jointVecs[idx];
                posAttr.setXYZ(i, v.x, v.y, v.z);
            }
            posAttr.needsUpdate = true;
            palmRef.current.geometry.computeVertexNormals();
        }

        // 3. Update Finger Segments (Cylinders)
        // We manually position and scale generic cylinders
        fingers.forEach((pair, i) => {
            const mesh = fingerRefs.current[i];
            if (mesh) {
                const start = jointVecs[pair[0]];
                const end = jointVecs[pair[1]];
                
                const dist = start.distanceTo(end);
                const mid = start.clone().add(end).multiplyScalar(0.5);
                
                mesh.position.copy(mid);
                mesh.lookAt(end);
                mesh.rotateX(Math.PI / 2); // Cylinder default is up-down, we need to orient it
                mesh.scale.set(1, dist, 1);
            }
        });
    });

    if (!landmarks || landmarks.length === 0) return null;

    return (
        <group>
            {/* Solid Palm */}
            <mesh ref={palmRef} geometry={palmGeometry}>
                <meshStandardMaterial 
                    color={color} 
                    side={THREE.DoubleSide} 
                    transparent 
                    opacity={0.8} 
                    roughness={0.3}
                />
            </mesh>
            
            {/* Fingers */}
            {fingers.map((_, i) => (
                <mesh 
                    key={i} 
                    ref={el => { if(el) fingerRefs.current[i] = el }}
                >
                    <cylinderGeometry args={[0.08, 0.08, 1, 8]} />
                    <meshStandardMaterial color={color} roughness={0.3} />
                </mesh>
            ))}

            <Joints jointVecs={jointVecs} color={color} />
        </group>
    );
};

// Helper for updating joint spheres without React re-renders
const Joints: React.FC<{ jointVecs: THREE.Vector3[], color: string }> = ({ jointVecs, color }) => {
    const meshRef = useRef<THREE.InstancedMesh>(null);
    const dummy = useMemo(() => new THREE.Object3D(), []);

    useFrame(() => {
        if(!meshRef.current) return;
        for(let i=0; i<21; i++) {
            dummy.position.copy(jointVecs[i]);
            dummy.updateMatrix();
            meshRef.current.setMatrixAt(i, dummy.matrix);
        }
        meshRef.current.instanceMatrix.needsUpdate = true;
    });

    return (
        <instancedMesh ref={meshRef} args={[undefined, undefined, 21]}>
            <sphereGeometry args={[0.09, 12, 12]} />
            <meshStandardMaterial color={color} roughness={0.5} />
        </instancedMesh>
    );
}


// --- MAIN SCENE ---

// Helper to generate random objects
const generateRandomObjects = (count: number): PhysicsObject[] => {
    const objects: PhysicsObject[] = [];
    const colors = ['#facc15', '#4ade80', '#a78bfa', '#f472b6', '#22d3ee'];
    
    for (let i = 0; i < count; i++) {
        objects.push({
            id: i,
            position: new THREE.Vector3(
                (Math.random() - 0.5) * (BOX_WIDTH - 2),
                (Math.random() - 0.5) * (BOX_HEIGHT - 2),
                (Math.random() - 0.5) * (BOX_DEPTH - 2)
            ),
            velocity: new THREE.Vector3(
                (Math.random() - 0.5) * 4,
                (Math.random() - 0.5) * 4,
                (Math.random() - 0.5) * 4
            ),
            radius: OBJECT_MIN_RADIUS + Math.random() * (OBJECT_MAX_RADIUS - OBJECT_MIN_RADIUS),
            mass: 1, 
            color: colors[i % colors.length]
        });
    }
    return objects;
};

const GameScene: React.FC<GameSceneProps> = ({ lastResultsRef }) => {
  const [objects, setObjects] = useState<PhysicsObject[]>(() => generateRandomObjects(INITIAL_OBJECT_COUNT));
  
  // Ref to store current frame hand positions for physics interaction only
  // (Rendering is handled by sub-components now)
  const currentHandSpheres = useRef<{pos: THREE.Vector3, radius: number}[]>([]);

  useFrame((state, delta) => {
      // 1. Physics & Collision Prep
      currentHandSpheres.current = [];
      const results = lastResultsRef.current.hands;
      
      if (results && results.landmarks) {
          results.landmarks.forEach((landmarks) => {
                if (!landmarks || landmarks.length === 0) return;

                // Duplicate the depth logic for physics calculation
                const p0 = landmarks[0];
                const p9 = landmarks[9];
                
                if (p0 && p9) {
                    const dx = p0.x - p9.x;
                    const dy = p0.y - p9.y;
                    const handScale = Math.sqrt(dx*dx + dy*dy);
                    const zDepthOffset = (handScale - 0.15) * -25.0; 

                    landmarks.forEach((lm) => {
                        const pos = mapHandToWorld(lm.x, lm.y, lm.z);
                        pos.z += zDepthOffset;
                        currentHandSpheres.current.push({
                            pos: pos,
                            radius: HAND_NODE_RADIUS
                        });
                    });
                }
          });
      }

      // 2. Physics Update
      const dt = Math.min(delta, 0.1); 

      setObjects(prevObjs => prevObjs.map(obj => {
          const nextPos = obj.position.clone().add(obj.velocity.clone().multiplyScalar(dt));
          let nextVel = obj.velocity.clone();

          // Gravity
          nextVel.y += GRAVITY * dt;

          // Wall Collisions
          const halfW = BOX_WIDTH / 2 - obj.radius;
          const halfH = BOX_HEIGHT / 2 - obj.radius;
          const halfD = BOX_DEPTH / 2 - obj.radius;

          if (nextPos.x > halfW) { nextPos.x = halfW; nextVel.x *= -WALL_BOUNCE; }
          if (nextPos.x < -halfW) { nextPos.x = -halfW; nextVel.x *= -WALL_BOUNCE; }
          
          if (nextPos.y > halfH) { nextPos.y = halfH; nextVel.y *= -WALL_BOUNCE; }
          if (nextPos.y < -halfH) { nextPos.y = -halfH; nextVel.y *= -WALL_BOUNCE; }

          if (nextPos.z > halfD) { nextPos.z = halfD; nextVel.z *= -WALL_BOUNCE; }
          if (nextPos.z < -halfD) { nextPos.z = -halfD; nextVel.z *= -WALL_BOUNCE; }

          // Hand Collision
          currentHandSpheres.current.forEach(handSphere => {
              const dist = nextPos.distanceTo(handSphere.pos);
              const minDist = obj.radius + handSphere.radius + 0.05; 
              
              if (dist < minDist) {
                  const pushDir = nextPos.clone().sub(handSphere.pos).normalize();
                  pushDir.add(new THREE.Vector3((Math.random()-0.5)*0.2, (Math.random()-0.5)*0.2, (Math.random()-0.5)*0.2));
                  pushDir.normalize();

                  const pushForce = 8.0; 
                  nextVel.add(pushDir.multiplyScalar(pushForce * dt));
                  
                  const overlap = minDist - dist;
                  nextPos.add(pushDir.multiplyScalar(overlap));
                  nextVel.multiplyScalar(1.05); 
              }
          });

          // Drag/Friction
          nextVel.multiplyScalar(FRICTION);

          return {
              ...obj,
              position: nextPos,
              velocity: nextVel
          };
      }));
  });

  return (
    <>
      <PerspectiveCameraWrapper />
      <color attach="background" args={['#050505']} />
      
      <ambientLight intensity={0.4} />
      <spotLight position={[10, 20, 10]} angle={0.3} penumbra={1} intensity={1} castShadow />
      <pointLight position={[-10, -10, -10]} intensity={0.5} color="blue" />

      {/* The Box Boundary */}
      <group>
        <gridHelper args={[BOX_WIDTH, 10, 0x444444, 0x111111]} position={[0, -BOX_HEIGHT/2, 0]} />
        {/* Wireframe Box */}
        <mesh>
             <boxGeometry args={[BOX_WIDTH, BOX_HEIGHT, BOX_DEPTH]} />
             <meshBasicMaterial color="#333" wireframe />
        </mesh>
      </group>

      {/* Floating Objects */}
      {objects.map(obj => (
          <Sphere key={obj.id} args={[obj.radius, 32, 32]} position={obj.position}>
              <meshStandardMaterial color={obj.color} roughness={0.1} metalness={0.6} />
          </Sphere>
      ))}

      {/* Render Face (In background) */}
      {/* We check for length > 0 to ensure we have a valid face before passing to FaceMesh */}
      {lastResultsRef.current.face && 
       lastResultsRef.current.face.faceLandmarks && 
       lastResultsRef.current.face.faceLandmarks.length > 0 && (
          <FaceMesh landmarks={lastResultsRef.current.face.faceLandmarks[0]} />
      )}

      {/* Render Hands (New Solid Mesh) */}
      {lastResultsRef.current.hands && lastResultsRef.current.hands.landmarks.map((landmarks, i) => {
          // Check for handedness existence
          const handedness = lastResultsRef.current.hands?.handedness[i]?.[0];
          const isRight = handedness ? handedness.categoryName === 'Right' : true; 
          
          return (
              <HandMesh 
                  key={`hand-${i}`} 
                  landmarks={landmarks} 
                  color={isRight ? COLORS.right : COLORS.left} 
                  isRight={isRight} 
              />
          );
      })}

      <Environment preset="night" />
    </>
  );
};

const PerspectiveCameraWrapper = () => {
    return <primitive object={new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 100)} position={[0, 0, BOX_DEPTH + 3]} />
}

export default GameScene;
