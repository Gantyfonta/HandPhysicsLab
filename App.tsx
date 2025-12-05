
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useRef, useState, useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import { Loader } from '@react-three/drei';
import { GameStatus } from './types';
import { useMediaPipe } from './hooks/useMediaPipe';
import GameScene from './components/GameScene';
import WebcamPreview from './components/WebcamPreview';
import { RefreshCw, VideoOff, Hand } from 'lucide-react';

const App: React.FC = () => {
  const [status, setStatus] = useState<GameStatus>(GameStatus.LOADING);
  const videoRef = useRef<HTMLVideoElement>(null);
  
  // We use the full results for the 3D hand visualization
  const { isCameraReady, lastResultsRef, error: cameraError } = useMediaPipe(videoRef);

  useEffect(() => {
      if (status === GameStatus.LOADING && isCameraReady) {
          setStatus(GameStatus.PLAYING);
      }
  }, [isCameraReady, status]);

  return (
    <div className="relative w-full h-screen bg-neutral-900 overflow-hidden font-sans select-none">
      {/* Hidden Video for Processing */}
      <video 
        ref={videoRef} 
        className="absolute opacity-0 pointer-events-none"
        playsInline
        muted
        autoPlay
        style={{ width: '640px', height: '480px' }}
      />

      {/* 3D Canvas */}
      <Canvas shadows dpr={[1, 2]}>
          {status === GameStatus.PLAYING && (
             <GameScene 
                lastResultsRef={lastResultsRef}
             />
          )}
      </Canvas>
      <Loader />

      {/* Webcam Mini-Map Preview */}
      <WebcamPreview 
          videoRef={videoRef} 
          resultsRef={lastResultsRef} 
          isCameraReady={isCameraReady} 
      />

      {/* UI Overlay */}
      <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-6 z-10">
          
          {/* Header */}
          <div className="flex justify-between items-start text-white w-full">
             <div>
                 <h1 className="text-3xl font-bold tracking-tight text-white/90">
                     Hand Physics <span className="text-blue-400">Lab</span>
                 </h1>
                 <p className="text-white/50 text-sm mt-1">Experimental Interface</p>
             </div>
          </div>

          {/* Messages */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-auto">
              
              {status === GameStatus.LOADING && (
                  <div className="bg-black/80 p-10 rounded-2xl flex flex-col items-center border border-white/10 backdrop-blur-md">
                      <div className="animate-spin rounded-full h-12 w-12 border-t-4 border-blue-500 mb-6"></div>
                      <h2 className="text-xl text-white font-bold mb-2">Initializing Tracking</h2>
                      <p className="text-blue-300/80">{!isCameraReady ? "Waiting for camera..." : "Loading models..."}</p>
                      {cameraError && <p className="text-red-500 mt-4 max-w-xs text-center">{cameraError}</p>}
                  </div>
              )}

              {status === GameStatus.PLAYING && !isCameraReady && (
                   <div className="bg-red-900/80 p-6 rounded-xl text-white flex gap-3 items-center">
                       <VideoOff />
                       <span>Camera lost. Please refresh or check permissions.</span>
                   </div>
              )}
          </div>

          {/* Footer Controls */}
          <div className="flex justify-between items-end w-full pointer-events-auto">
              <div className="bg-black/40 backdrop-blur-md p-4 rounded-xl border border-white/5 max-w-sm text-sm text-gray-300">
                  <div className="flex items-center gap-2 mb-2 text-blue-300">
                      <Hand className="w-4 h-4" />
                      <span className="font-bold">Instructions</span>
                  </div>
                  <p>Move your hands into the frame. Each joint on your hand is a physical object that can push the floating spheres.</p>
              </div>

              <button 
                  onClick={() => window.location.reload()}
                  className="bg-white/10 hover:bg-white/20 text-white p-3 rounded-full transition-all"
                  title="Reset Simulation"
              >
                  <RefreshCw className="w-6 h-6" />
              </button>
          </div>
      </div>
    </div>
  );
};

export default App;
