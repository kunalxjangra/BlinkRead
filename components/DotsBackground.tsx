'use client';

import { useEffect, useState } from 'react';

export default function DotsBackground() {
  const [mounted, setMounted] = useState(false);
  const [hasMoved, setHasMoved] = useState(false);
  const [dots, setDots] = useState<any[]>([]);

  useEffect(() => {
    const generatedDots = Array.from({ length: 120 }).map((_, i) => ({
      id: i,
      top: `${Math.random() * 100}%`,
      left: `${Math.random() * 100}%`,
      duration: `${3 + Math.random() * 5}s`,
      moveX: `${(Math.random() - 0.5) * 50}px`,
      moveY: `${(Math.random() - 0.5) * 50}px`,
      size: `${1 + Math.random() * 2}px`,
      color: ['#00ffaa', '#0088ff', '#ffcc00', '#ff00ff', '#00ffff'][Math.floor(Math.random() * 5)]
    }));
    setDots(generatedDots);
    setMounted(true);
  }, []);

  if (!mounted) {
    return <div className="dotsBg" />;
  }

  return (
    <div className={`dotsBg ${hasMoved ? 'mouse-moved' : ''}`}>
      {dots.map(dot => (
        <div 
          key={dot.id} 
          className="dot" 
          style={{ 
            top: dot.top, 
            left: dot.left, 
            width: dot.size,
            height: dot.size,
            '--duration': dot.duration,
            '--moveX': dot.moveX,
            '--moveY': dot.moveY,
            background: dot.color,
            boxShadow: `0 0 8px ${dot.color}80`
          } as any} 
        />
      ))}
    </div>
  );
}
