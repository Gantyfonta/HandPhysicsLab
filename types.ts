/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import * as THREE from 'three';
import { HandLandmarkerResult, FaceLandmarkerResult } from '@mediapipe/tasks-vision';

export enum GameStatus {
  LOADING = 'LOADING',
  IDLE = 'IDLE',
  PLAYING = 'PLAYING',
}

export type HandType = 'left' | 'right';

export interface PhysicsObject {
  id: number;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  radius: number;
  mass: number;
  color: string;
}

export interface NoteData {
  id: number;
  time: number;
  lineIndex: number;
  lineLayer: number;
  type: HandType;
  hit: boolean;
  missed: boolean;
  hitTime?: number;
}

export interface TrackingResults {
  hands: HandLandmarkerResult | null;
  face: FaceLandmarkerResult | null;
}

export const COLORS = {
  left: '#ef4444',  // Red-ish
  right: '#3b82f6', // Blue-ish
  track: '#111111',
  hittable: '#ffffff'
};