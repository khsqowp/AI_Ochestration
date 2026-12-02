package com.orchestration.updates;

import com.orchestration.auth.AuthService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/dashboard-updates")
public class DashboardUpdateController {
  private final DashboardUpdateService service;

  public DashboardUpdateController(DashboardUpdateService service) { this.service = service; }

  @GetMapping("/last-seen")
  public LastSeenResponse lastSeen(@AuthenticationPrincipal AuthService.UserProfile principal) {
    return new LastSeenResponse(service.lastSeenDate(UUID.fromString(principal.id())).toString());
  }

  @PostMapping("/last-seen")
  public ResponseEntity<Void> markSeen(@AuthenticationPrincipal AuthService.UserProfile principal, @Valid @RequestBody MarkSeenRequest request) {
    service.markSeen(UUID.fromString(principal.id()), LocalDate.parse(request.date()));
    return ResponseEntity.ok().build();
  }

  public record LastSeenResponse(String lastSeenDate) {}
  public record MarkSeenRequest(@NotBlank String date) {}
}
