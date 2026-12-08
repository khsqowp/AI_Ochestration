package com.orchestration.diag;

import java.util.List;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/diag/stack-cve")
class StackCveController {
  private final StackCveService service;

  StackCveController(StackCveService service) { this.service = service; }

  @PostMapping
  List<StackCveService.StackResult> lookup(@RequestBody Request request) {
    List<StackCveService.StackQuery> queries = request == null || request.items() == null ? List.of()
        : request.items().stream().map(item -> new StackCveService.StackQuery(item.product(), item.version())).toList();
    return service.lookup(queries);
  }

  record Item(String product, String version) {}
  record Request(List<Item> items) {}
}
