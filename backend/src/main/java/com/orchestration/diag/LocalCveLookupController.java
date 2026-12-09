package com.orchestration.diag;

import java.util.List;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.BAD_REQUEST;

@RestController
@RequestMapping("/api/diag/local-cve-lookup")
class LocalCveLookupController {
  private final LocalCveLookupService service;
  private final LocalCveDismissalService dismissals;

  LocalCveLookupController(LocalCveLookupService service, LocalCveDismissalService dismissals) {
    this.service = service; this.dismissals = dismissals;
  }

  @PostMapping
  List<LocalCveLookupService.ItemResult> lookup(@RequestBody Request request) {
    List<LocalCveLookupService.Query> queries = request == null || request.items() == null ? List.of()
        : request.items().stream().map(item -> item == null ? null
            : new LocalCveLookupService.Query(item.product(), item.version())).toList();
    return service.lookup(queries);
  }

  @PostMapping("/feedback")
  void feedback(@RequestBody Feedback request) {
    if (request == null || request.product() == null || request.vendor() == null || request.candidateProduct() == null
        || request.product().isBlank() || request.vendor().isBlank() || request.candidateProduct().isBlank()
        || request.product().length() > LocalCveLookupService.MAX_LENGTH
        || request.vendor().length() > LocalCveLookupService.MAX_LENGTH
        || request.candidateProduct().length() > LocalCveLookupService.MAX_LENGTH) {
      throw new ResponseStatusException(BAD_REQUEST, "입력값은 비어 있을 수 없고 각각 200자 이하여야 합니다.");
    }
    dismissals.recordDismissal(LocalCveLookupService.norm(request.product()), request.vendor(), request.candidateProduct());
  }

  record Item(String product, String version) {}
  record Request(List<Item> items) {}
  record Feedback(String product, String vendor, String candidateProduct) {}
}
