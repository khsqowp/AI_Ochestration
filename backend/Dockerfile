FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /workspace
COPY pom.xml .
RUN mvn -q -DskipTests dependency:go-offline
COPY src src
RUN mvn -q -DskipTests package

FROM eclipse-temurin:21-jre-alpine
# Pin the uid/gid explicitly: addgroup/adduser -S alone auto-assigns the next free *system* id, which
# is not reproducible across rebuilds (it shifted from 1000 to 101 at some point when the base image's
# already-taken system ids changed) -- the host-mounted inbox/ directories are chowned to 1000:1000 from
# when the container first ran as that uid, so a later rebuild landing on a different uid silently loses
# write access to them (reads still work via "other" perms, so this broke uploads/writes, not reads).
RUN apk upgrade --no-cache && addgroup -g 1000 -S app && adduser -u 1000 -S app -G app
WORKDIR /app
COPY --from=build /workspace/target/*.jar app.jar
USER app
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]

