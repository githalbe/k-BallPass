/** @type {import('next').NextConfig} */
const nextConfig = {
  // 서버 없이 정적 파일(out/)로 내보낸다. Vercel·GitHub Pages 어디든 out/ 을 올리면 된다
  output: 'export',
  // GitHub Pages 처럼 하위 경로(/K-ChargeShot/)에서 열 때만 경로 앞머리를 붙인다
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || '',
  trailingSlash: true,
};

export default nextConfig;
