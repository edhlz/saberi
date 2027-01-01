# whisper.cpp embeds its Vulkan shaders once per model format, some twenty of them: 35 MB of the
# app. The voice models it downloads (MODELS, dictation.rs) are q5_0 and q5_1, with f16 and f32
# inside, so the other formats' shaders go in empty. ggml only builds a shader when a model asks
# for it, so nothing ever reads those. A model in another format needs its name off this list.
#
# CMake runs this after each project() of whisper.cpp's build (.cargo/config.toml), and it edits
# the copy of the sources in the build folder, before they compile.
if (NOT PROJECT_NAME STREQUAL "ggml")
    return()
endif()

# Some shaders include rte.glsl twice, once through another header, and so declare its rounding
# mode twice: shaderc 2026.5 refuses that. A guard makes the second time count for nothing.
set(_rte "${CMAKE_CURRENT_SOURCE_DIR}/src/ggml-vulkan/vulkan-shaders/rte.glsl")
if (EXISTS "${_rte}")
    file(READ "${_rte}" _rte_src)
    if (NOT _rte_src MATCHES "SABERI_RTE")
        file(WRITE "${_rte}" "#ifndef SABERI_RTE\n#define SABERI_RTE\n${_rte_src}\n#endif // SABERI_RTE\n")
    endif()
endif()

set(_gen "${CMAKE_CURRENT_SOURCE_DIR}/src/ggml-vulkan/vulkan-shaders/vulkan-shaders-gen.cpp")
if (NOT EXISTS "${_gen}")
    return()
endif()
file(READ "${_gen}" _src)
if (_src MATCHES "saberi_unused")
    return()
endif()

function(_saberi_replace from to)
    string(FIND "${_src}" "${from}" _at)
    if (_at EQUAL -1)
        message(FATAL_ERROR "whisper-shaders.cmake: whisper.cpp's shader generator changed; not found: ${from}")
    endif()
    string(REPLACE "${from}" "${to}" _src "${_src}")
    set(_src "${_src}" PARENT_SCOPE)
endfunction()

_saberi_replace("static std::vector<std::future<void>> compiles;" [=[
static bool saberi_unused(const std::string& name) {
    for (const char * t : {"_q4_0", "_q4_1", "_q8_0", "_q2_k", "_q3_k", "_q4_k", "_q5_k", "_q6_k", "_iq1_", "_iq2_", "_iq3_", "_iq4_", "_mxfp4", "_bf16"}) {
        if (name.find(t) != std::string::npos) return true;
    }
    return false;
}

static std::vector<std::future<void>> compiles;]=])

# The first shader of each file compiles anyway: it writes the file's dependencies for CMake.
_saberi_replace("    compile_count_guard slot = acquire_compile_slot();
    compiles.push_back(" [=[
    if (saberi_unused(name) && !generate_dep_file) {
        std::lock_guard<std::mutex> guard(lock);
        shader_fnames.push_back(std::make_pair(name, out_path));
        return;
    }

    compile_count_guard slot = acquire_compile_slot();
    compiles.push_back(]=])

_saberi_replace("            std::string data = read_binary_file(path);" [=[
            if (saberi_unused(name)) {
                src << "const uint64_t " << name << "_len = 0;\n";
                src << "const unsigned char " << name << "_data[1] = {0};\n\n";
                continue;
            }
            std::string data = read_binary_file(path);]=])

file(WRITE "${_gen}" "${_src}")
message(STATUS "Vulkan shaders: only the formats the voice models use")
