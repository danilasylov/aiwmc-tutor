import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Соседний package-lock.json в корне asyl-book сбивает автоопределение workspace root
  // Turbopack'ом — этот проект самостоятельный, root — сама эта папка.
  turbopack: {
    root: path.join(__dirname),
  },
};

export default nextConfig;
