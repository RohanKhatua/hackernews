/** @type {import('next').NextConfig} */
const nextConfig = {
	// The Prisma runtime must be resolved by OpenNext for the Workers build
	// (opennext.js.org/cloudflare/howtos/db). The client itself is generated
	// into `app/generated/prisma` by the `prisma-client` generator.
	serverExternalPackages: ["@prisma/client"],
	images: {
		unoptimized: true,
	},
};

export default nextConfig;
