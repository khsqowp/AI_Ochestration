FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# 앱 코드는 root 소유 + 읽기 전용(런타임에 스스로를 바꿀 수 없다). 쓰기는 데이터 볼륨(/app/data)과 tmpfs(/tmp)만.
COPY src ./src
COPY public ./public
RUN mkdir -p /app/data && chown node:node /app/data

USER node
EXPOSE 5555

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5555)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

CMD ["node", "src/index.js"]
