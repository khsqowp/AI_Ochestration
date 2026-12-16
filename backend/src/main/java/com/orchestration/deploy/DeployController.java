package com.orchestration.deploy;

import java.time.Instant;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** ADMIN-only via the {@code /api/admin/**} path rule in SecurityConfig. */
@RestController
@RequestMapping("/api/admin/deploy")
public class DeployController {
  private final DeployTriggerService service;
  DeployController(DeployTriggerService service) { this.service = service; }

  @PostMapping("/trigger")
  public Response trigger() { return new Response(service.trigger()); }

  public record Response(Instant requestedAt) {}
}
