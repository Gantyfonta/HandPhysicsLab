/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

// Physics World Config
export const BOX_WIDTH = 10;
export const BOX_HEIGHT = 7;
export const BOX_DEPTH = 6;

// Physics Properties
export const GRAVITY = -9.8;
export const FRICTION = 0.99;
export const BOUNCE_DAMPING = 0.8;
export const WALL_BOUNCE = 0.7;

export const HAND_NODE_RADIUS = 0.12;

// Initial Objects to spawn
export const INITIAL_OBJECT_COUNT = 30; // Increased for more fun
export const OBJECT_MIN_RADIUS = 0.3;
export const OBJECT_MAX_RADIUS = 0.6;

// Hand Topology
export const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4], // Thumb
    [0, 5], [5, 6], [6, 7], [7, 8], // Index
    [0, 9], [9, 10], [10, 11], [11, 12], // Middle
    [0, 13], [13, 14], [14, 15], [15, 16], // Ring
    [0, 17], [17, 18], [18, 19], [19, 20], // Pinky
    [5, 9], [9, 13], [13, 17], [0, 5], [0, 17] // Palm
];

// Rhythm Game / Note Config (Kept for compatibility if needed, though unused in physics mode)
export const LANE_X_POSITIONS = [-1.5, -0.5, 0.5, 1.5];
export const LAYER_Y_POSITIONS = [0.8, 1.5];
export const NOTE_SIZE = 0.4;