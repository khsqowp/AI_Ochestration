package com.orchestration.diag;

import java.util.List;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/diag/local-cve-lookup")
class LocalCveLookupController {
  private final LocalCveLookupService service;

  LocalCveLookupController(LocalCveLookupService service) { this.service = service; }

  @PostMapping
  List<LocalCveLookupService.ItemResult> lookup(@RequestBody Request request) {
    List<LocalCveLookupService.Query> queries = request == null || request.items() == null ? List.of()
        : request.items().stream().map(item -> item == null ? null
            : new LocalCveLookupService.Query(item.product(), item.version())).toList();
    return service.lookup(queries);
  }

  record Item(String product, String version) {}
  record Request(List<Item> items) {}
}
