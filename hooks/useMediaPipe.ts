
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useRef, useState } from 'react';
import { HandLandmarker, FaceLandmarker, FilesetResolver, HandLandmarkerResult, NormalizedLandmark } from '@mediapipe/tasks-vision';
import * as THREE from 'three';
import { TrackingResults } from '../types';

// Mapping 2D normalized coordinates to 3D game world.
export const mapHandToWorld = (x: number, y: number, z: number = 0): THREE.Vector3 => {
  const GAME_X_RANGE = 10; 
  const GAME_Y_RANGE = 7;
  // Offset to center the coordinate system (0,0 is center of screen)
  const Y_OFFSET = 0; 

  // Invert X because the webcam is usually mirrored for the user
  const worldX = (0.5 - x) * GAME_X_RANGE; 
  const worldY = (1.0 - y) * GAME_Y_RANGE - (GAME_Y_RANGE / 2) + Y_OFFSET;
  
  // Invert Z mapping logic:
  // User wants: Closer to camera (negative relative z) -> Farther forward (Negative World Z).
  // So we use a positive scalar. 
  const worldZ = (z * GAME_X_RANGE * 2.5); 

  return new THREE.Vector3(worldX, worldY, worldZ);
};

// Configuration for prediction and smoothing
const PREDICTION_TIME_MS = 250; 
const PREDICTION_FRICTION = 0.92; 
const LANDMARK_SMOOTHING = 0.5; 

interface HandState {
    landmarks: NormalizedLandmark[];
    worldLandmarks: { x: number; y: number; z: number }[];
    handedness: { score: number; index: number; categoryName: string; displayName: string };
    velocity: { x: number; y: number; z: number }; 
    lastCentroid: { x: number; y: number; z: number };
    lastSeenTime: number;
    isTracking: boolean; 
}

export const useMediaPipe = (videoRef: React.RefObject<HTMLVideoElement | null>) => {
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handStatesRef = useRef<{ left: HandState | null; right: HandState | null }>({
    left: null,
    right: null
  });

  // Updated to hold both hands and face data
  const lastResultsRef = useRef<TrackingResults>({ hands: null, face: null });

  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const faceLandmarkerRef = useRef<FaceLandmarker | null>(null);
  
  const requestRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number>(0);

  useEffect(() => {
    let isActive = true;

    const setupMediaPipe = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.9/wasm"
        );
        
        if (!isActive) return;

        // Initialize Hand Landmarker
        const handLandmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
            delegate: "GPU"
          },
          runningMode: "VIDEO",
          numHands: 2,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5
        });

        // Initialize Face Landmarker
        const faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task`,
            delegate: "GPU"
          },
          runningMode: "VIDEO",
          numFaces: 1,
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false
        });

        if (!isActive) {
             handLandmarker.close();
             faceLandmarker.close();
             return;
        }

        handLandmarkerRef.current = handLandmarker;
        faceLandmarkerRef.current = faceLandmarker;
        startCamera();
      } catch (err: any) {
        console.error("Error initializing MediaPipe:", err);
        setError(`Failed to load tracking models: ${err.message}`);
      }
    };

    const startCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 }
          }
        });

        if (videoRef.current && isActive) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadeddata = () => {
             if (isActive) {
                 setIsCameraReady(true);
                 lastFrameTimeRef.current = performance.now();
                 predictWebcam();
             }
          };
        }
      } catch (err) {
        console.error("Camera Error:", err);
        setError("Could not access camera.");
      }
    };

    const predictWebcam = () => {
        if (!videoRef.current || !handLandmarkerRef.current || !faceLandmarkerRef.current || !isActive) return;

        const video = videoRef.current;
        if (video.videoWidth > 0 && video.videoHeight > 0) {
             let startTimeMs = performance.now();
             const dt = (startTimeMs - lastFrameTimeRef.current) / 1000;
             lastFrameTimeRef.current = startTimeMs;

             try {
                 // Run both detections
                 const handResults = handLandmarkerRef.current.detectForVideo(video, startTimeMs);
                 const faceResults = faceLandmarkerRef.current.detectForVideo(video, startTimeMs);
                 
                 // Process Hands (Prediction/Smoothing)
                 const smoothedHands = processHandResultsWithPrediction(handResults, startTimeMs, dt);
                 
                 // Update Global Ref
                 lastResultsRef.current = {
                     hands: smoothedHands,
                     face: faceResults
                 };

             } catch (e) {
                 console.warn("Detection failed this frame", e);
             }
        }

        requestRef.current = requestAnimationFrame(predictWebcam);
    };

    const processHandResultsWithPrediction = (results: HandLandmarkerResult, time: number, dt: number) => {
        const states = handStatesRef.current;
        const foundHands = new Set<string>();

        // 1. Process Detected Hands
        if (results.landmarks) {
            results.landmarks.forEach((landmarks, index) => {
                const classification = results.handedness[index][0];
                const handType = classification.categoryName.toLowerCase() as 'left' | 'right'; 
                
                const prevState = states[handType];
                const centroid = { x: landmarks[0].x, y: landmarks[0].y, z: landmarks[0].z || 0 }; 

                let velocity = { x: 0, y: 0, z: 0 };
                let smoothLandmarks = landmarks;

                if (prevState) {
                    if (dt > 0) {
                        velocity = {
                            x: (centroid.x - prevState.lastCentroid.x) / dt,
                            y: (centroid.y - prevState.lastCentroid.y) / dt,
                            z: (centroid.z - prevState.lastCentroid.z) / dt,
                        };
                    }
                    smoothLandmarks = landmarks.map((lm, i) => {
                        const prevLm = prevState.landmarks[i];
                        return {
                            x: prevLm.x * LANDMARK_SMOOTHING + lm.x * (1 - LANDMARK_SMOOTHING),
                            y: prevLm.y * LANDMARK_SMOOTHING + lm.y * (1 - LANDMARK_SMOOTHING),
                            z: (prevLm.z || 0) * LANDMARK_SMOOTHING + (lm.z || 0) * (1 - LANDMARK_SMOOTHING),
                            visibility: lm.visibility
                        };
                    });
                }

                // Safety check for worldLandmarks which might be undefined in some cases
                const currentWorldLandmarks = results.worldLandmarks && results.worldLandmarks[index] 
                    ? results.worldLandmarks[index] 
                    : [];

                states[handType] = {
                    landmarks: smoothLandmarks,
                    worldLandmarks: currentWorldLandmarks,
                    handedness: classification,
                    velocity,
                    lastCentroid: { x: smoothLandmarks[0].x, y: smoothLandmarks[0].y, z: smoothLandmarks[0].z || 0 },
                    lastSeenTime: time,
                    isTracking: true
                };

                foundHands.add(handType);
            });
        }

        // 2. Process Missing Hands (Prediction)
        ['left', 'right'].forEach((type) => {
            const handType = type as 'left' | 'right';
            if (!foundHands.has(handType)) {
                const state = states[handType];
                if (state) {
                    const timeSinceLost = time - state.lastSeenTime;
                    if (timeSinceLost < PREDICTION_TIME_MS) {
                        state.velocity.x *= PREDICTION_FRICTION;
                        state.velocity.y *= PREDICTION_FRICTION;
                        state.velocity.z *= PREDICTION_FRICTION;

                        const predictedLandmarks = state.landmarks.map(lm => ({
                            x: lm.x + state.velocity.x * dt,
                            y: lm.y + state.velocity.y * dt,
                            z: (lm.z || 0) + state.velocity.z * dt,
                            visibility: lm.visibility
                        }));
                        
                        state.lastCentroid.x += state.velocity.x * dt;
                        state.lastCentroid.y += state.velocity.y * dt;
                        state.lastCentroid.z += state.velocity.z * dt;

                        state.landmarks = predictedLandmarks;
                        state.isTracking = false; 
                    } else {
                        states[handType] = null;
                    }
                }
            }
        });

        // 3. Reconstruct Result
        const aggregatedLandmarks: NormalizedLandmark[][] = [];
        const aggregatedWorldLandmarks: { x: number; y: number; z: number }[][] = [];
        const aggregatedHandedness: any[][] = [];

        ['left', 'right'].forEach((type) => {
             const state = states[type as 'left' | 'right'];
             if (state) {
                 aggregatedLandmarks.push(state.landmarks);
                 aggregatedWorldLandmarks.push(state.worldLandmarks); 
                 aggregatedHandedness.push([state.handedness]);
             }
        });

        return {
            landmarks: aggregatedLandmarks,
            worldLandmarks: aggregatedWorldLandmarks,
            handedness: aggregatedHandedness
        } as HandLandmarkerResult;
    };

    setupMediaPipe();

    return () => {
      isActive = false;
      if (requestRef.current) {
          cancelAnimationFrame(requestRef.current);
      }
      if (handLandmarkerRef.current) {
          handLandmarkerRef.current.close();
      }
      if (faceLandmarkerRef.current) {
          faceLandmarkerRef.current.close();
      }
      if (videoRef.current && videoRef.current.srcObject) {
          const stream = videoRef.current.srcObject as MediaStream;
          stream.getTracks().forEach(t => t.stop());
      }
    };
  }, [videoRef]);

  return { isCameraReady, lastResultsRef, error };
};
